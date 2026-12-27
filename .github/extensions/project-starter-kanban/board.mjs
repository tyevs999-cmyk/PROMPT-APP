import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const COLUMNS = Object.freeze([
    Object.freeze({ id: "backlog", title: "Backlog" }),
    Object.freeze({ id: "in_progress", title: "In progress" }),
    Object.freeze({ id: "done", title: "Done" }),
]);

const FORMAT = "project-starter-kanban";
const VERSION = 1;
const COLUMN_IDS = new Set(COLUMNS.map(({ id }) => id));
const CARD_FIELDS = ["id", "title", "description", "column", "createdAt", "updatedAt"];
const locks = new Map();

function boardError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

function boardLocation(workspaceRoot, storageRoot) {
    if (typeof workspaceRoot !== "string" || workspaceRoot.length === 0) {
        throw boardError("invalid_input", "A project workspace is required.");
    }
    const identity = path.resolve(workspaceRoot);
    const hashInput = process.platform === "win32" ? identity.toLowerCase() : identity;
    const key = createHash("sha256").update(hashInput).digest("hex");
    return { identity, filePath: path.join(storageRoot, `${key}.json`) };
}

function withLock(filePath, operation) {
    const previous = locks.get(filePath) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    locks.set(filePath, current);
    return current.finally(() => {
        if (locks.get(filePath) === current) locks.delete(filePath);
    });
}

function validateCard(card) {
    if (!card || typeof card !== "object" || Array.isArray(card)) return false;
    if (Object.keys(card).sort().join("|") !== [...CARD_FIELDS].sort().join("|")) return false;
    return typeof card.id === "string"
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(card.id)
        && typeof card.title === "string"
        && card.title.trim().length > 0
        && card.title.length <= 160
        && typeof card.description === "string"
        && card.description.length <= 500
        && COLUMN_IDS.has(card.column)
        && isTimestamp(card.createdAt)
        && isTimestamp(card.updatedAt);
}

function isTimestamp(value) {
    return typeof value === "string"
        && Number.isFinite(Date.parse(value))
        && new Date(value).toISOString() === value;
}

function validateState(state, identity) {
    if (!state || typeof state !== "object" || Array.isArray(state)
        || Object.keys(state).sort().join("|") !== ["format", "version", "workspaceIdentity", "cards"].sort().join("|")
        || state.format !== FORMAT
        || state.version !== VERSION
        || state.workspaceIdentity !== identity
        || !Array.isArray(state.cards)
        || !state.cards.every(validateCard)
        || new Set(state.cards.map(({ id }) => id)).size !== state.cards.length) {
        throw boardError("corrupt_data", "The Kanban board data is corrupt or uses an unsupported format.");
    }
    return state;
}

async function writeState(filePath, state) {
    const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, {
            encoding: "utf8",
            flag: "wx",
        });
        await rename(temporaryPath, filePath);
    } catch {
        try {
            await unlink(temporaryPath);
        } catch {
            // Preserve the original storage failure.
        }
        throw boardError("storage_error", "The Kanban board could not be saved.");
    }
}

async function readState(filePath, identity) {
    try {
        const raw = await readFile(filePath, "utf8");
        let state;
        try {
            state = JSON.parse(raw);
        } catch {
            throw boardError("corrupt_data", "The Kanban board data is not valid JSON.");
        }
        return validateState(state, identity);
    } catch (error) {
        if (error?.code !== "ENOENT") {
            if (["corrupt_data", "storage_error"].includes(error?.code)) throw error;
            throw boardError("storage_error", "The Kanban board could not be read.");
        }
        const state = {
            format: FORMAT,
            version: VERSION,
            workspaceIdentity: identity,
            cards: [],
        };
        await writeState(filePath, state);
        return state;
    }
}

async function loadState(location) {
    try {
        await mkdir(path.dirname(location.filePath), { recursive: true });
    } catch {
        throw boardError("storage_error", "The Kanban board storage directory could not be created.");
    }
    return readState(location.filePath, location.identity);
}

function publicBoard(state) {
    return {
        columns: COLUMNS.map((column) => ({ ...column })),
        cards: state.cards.map((card) => ({ ...card })),
    };
}

function validateRecord(value, allowedKeys, requiredKeys) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw boardError("invalid_input", "The action input must be an object.");
    }
    const keys = Object.keys(value);
    if (keys.some((key) => !allowedKeys.includes(key))
        || requiredKeys.some((key) => !Object.hasOwn(value, key))) {
        throw boardError("invalid_input", "The action input contains missing or unsupported fields.");
    }
}

function validateTitle(value) {
    if (typeof value !== "string" || value.trim().length === 0 || value.length > 160) {
        throw boardError("invalid_input", "A card title must contain 1 to 160 characters.");
    }
    return value.trim();
}

function validateDescription(value) {
    if (value === undefined) return "";
    if (typeof value !== "string" || value.length > 500) {
        throw boardError("invalid_input", "A card description must contain no more than 500 characters.");
    }
    return value.trim();
}

function validateColumn(value) {
    if (typeof value !== "string" || !COLUMN_IDS.has(value)) {
        throw boardError("invalid_input", "Choose Backlog, In progress, or Done.");
    }
    return value;
}

function validateCardId(value) {
    if (typeof value !== "string"
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
        throw boardError("invalid_input", "A valid card ID is required.");
    }
    return value;
}

export async function readBoard(workspaceRoot, storageRoot) {
    const location = boardLocation(workspaceRoot, storageRoot);
    return withLock(location.filePath, async () => publicBoard(await loadState(location)));
}

export async function addCard(workspaceRoot, storageRoot, input) {
    validateRecord(input, ["title", "description", "column"], ["title"]);
    const title = validateTitle(input.title);
    const description = validateDescription(input.description);
    const column = input.column === undefined ? "backlog" : validateColumn(input.column);
    const location = boardLocation(workspaceRoot, storageRoot);

    return withLock(location.filePath, async () => {
        const state = await loadState(location);
        const now = new Date().toISOString();
        const card = { id: randomUUID(), title, description, column, createdAt: now, updatedAt: now };
        state.cards.push(card);
        await writeState(location.filePath, state);
        return { card: { ...card } };
    });
}

export async function moveCard(workspaceRoot, storageRoot, input) {
    validateRecord(input, ["cardId", "column"], ["cardId", "column"]);
    const cardId = validateCardId(input.cardId);
    const column = validateColumn(input.column);
    const location = boardLocation(workspaceRoot, storageRoot);

    return withLock(location.filePath, async () => {
        const state = await loadState(location);
        const card = state.cards.find((item) => item.id === cardId);
        if (!card) throw boardError("not_found", "That Kanban card no longer exists.");
        card.column = column;
        card.updatedAt = new Date().toISOString();
        await writeState(location.filePath, state);
        return { card: { ...card } };
    });
}

export async function deleteCard(workspaceRoot, storageRoot, input) {
    validateRecord(input, ["cardId"], ["cardId"]);
    const cardId = validateCardId(input.cardId);
    const location = boardLocation(workspaceRoot, storageRoot);

    return withLock(location.filePath, async () => {
        const state = await loadState(location);
        const index = state.cards.findIndex((item) => item.id === cardId);
        if (index < 0) throw boardError("not_found", "That Kanban card no longer exists.");
        state.cards.splice(index, 1);
        await writeState(location.filePath, state);
        return { deleted: true, cardId };
    });
}
