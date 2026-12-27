import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CanvasError, createCanvas, joinSession } from "@github/copilot-sdk/extension";
import declaration from "./extension.json" with { type: "json" };
import { addCard, deleteCard, moveCard, readBoard } from "./board.mjs";
import { startBoardServer } from "./server.mjs";

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const copilotHome = process.env.COPILOT_HOME || path.join(homedir(), ".copilot");
const storageRoot = path.join(copilotHome, "extension-data", "project-starter-kanban");
const servers = new Map();
const pendingServers = new Map();

function toCanvasError(error, fallbackCode, fallbackMessage) {
    if (error instanceof CanvasError) return error;
    if (["invalid_input", "not_found", "corrupt_data"].includes(error?.code)) {
        return new CanvasError(error.code, error.message);
    }
    return new CanvasError(fallbackCode, fallbackMessage);
}

async function runAction(operation) {
    try {
        return await operation();
    } catch (error) {
        throw toCanvasError(error, "storage_error", "The Kanban board could not be read or saved.");
    }
}

async function getOrStartServer(instanceId) {
    const existing = servers.get(instanceId);
    if (existing) return existing;

    let pending = pendingServers.get(instanceId);
    if (!pending) {
        pending = startBoardServer(workspaceRoot, storageRoot)
            .then((entry) => {
                servers.set(instanceId, entry);
                return entry;
            })
            .finally(() => {
                pendingServers.delete(instanceId);
            });
        pendingServers.set(instanceId, pending);
    }
    return pending;
}

const actionHandlers = {
    add_card: async ({ input }) => runAction(() => addCard(workspaceRoot, storageRoot, input)),
    move_card: async ({ input }) => runAction(() => moveCard(workspaceRoot, storageRoot, input)),
    delete_card: async ({ input }) => runAction(() => deleteCard(workspaceRoot, storageRoot, input)),
};

const [canvasDeclaration] = declaration.canvases;
const actions = canvasDeclaration.actions?.map((action) => {
    const handler = actionHandlers[action.name];
    if (typeof handler !== "function") {
        throw new Error(`No handler for canvas action "${action.name}"`);
    }
    return { ...action, handler };
});

await joinSession({
    canvases: [
        createCanvas({
            ...canvasDeclaration,
            ...(actions ? { actions } : {}),
            open: async ({ instanceId }) => {
                try {
                    await readBoard(workspaceRoot, storageRoot);
                } catch (error) {
                    throw toCanvasError(error, "storage_error", "The Kanban board could not be opened.");
                }

                let entry;
                try {
                    entry = await getOrStartServer(instanceId);
                } catch {
                    throw new CanvasError("server_error", "The Kanban board server could not be started.");
                }
                return { title: canvasDeclaration.displayName, url: entry.url };
            },
            onClose: async ({ instanceId }) => {
                const pending = pendingServers.get(instanceId);
                if (pending) await pending;
                const entry = servers.get(instanceId);
                if (!entry) return;
                servers.delete(instanceId);
                await new Promise((resolve, reject) => {
                    entry.server.close((error) => error ? reject(error) : resolve());
                }).catch(() => {
                    throw new CanvasError("server_error", "The Kanban board server could not be stopped.");
                });
            },
        }),
    ],
});
