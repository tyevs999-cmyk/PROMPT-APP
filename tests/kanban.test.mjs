import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { addCard, deleteCard, moveCard, readBoard } from "../.github/extensions/project-starter-kanban/board.mjs";

async function createFixture(t) {
    const root = await mkdtemp(path.join(tmpdir(), "project-starter-kanban-"));
    const workspaceRoot = path.join(root, "workspace");
    const storageRoot = path.join(root, "extension-data");
    await mkdir(workspaceRoot);
    t.after(() => rm(root, { recursive: true, force: true }));
    return { workspaceRoot, storageRoot };
}

test("initializes an empty board with the three project columns", async (t) => {
    const { workspaceRoot, storageRoot } = await createFixture(t);
    const board = await readBoard(workspaceRoot, storageRoot);

    assert.deepEqual(board.columns.map(({ title }) => title), ["Backlog", "In progress", "Done"]);
    assert.deepEqual(board.cards, []);
});

test("adds, moves, and deletes cards with validated input", async (t) => {
    const { workspaceRoot, storageRoot } = await createFixture(t);
    const { card } = await addCard(workspaceRoot, storageRoot, {
        title: "  Write tests  ",
        description: "Cover the new board",
    });
    assert.equal(card.title, "Write tests");
    assert.equal(card.column, "backlog");

    const moved = await moveCard(workspaceRoot, storageRoot, {
        cardId: card.id,
        column: "in_progress",
    });
    assert.equal(moved.card.column, "in_progress");
    assert.deepEqual(await deleteCard(workspaceRoot, storageRoot, { cardId: card.id }), {
        deleted: true,
        cardId: card.id,
    });
    assert.deepEqual((await readBoard(workspaceRoot, storageRoot)).cards, []);
    await assert.rejects(
        addCard(workspaceRoot, storageRoot, { title: "   " }),
        { code: "invalid_input" },
    );
});

test("serializes concurrent updates to the same project board", async (t) => {
    const { workspaceRoot, storageRoot } = await createFixture(t);
    await Promise.all(Array.from({ length: 12 }, (_, index) =>
        addCard(workspaceRoot, storageRoot, { title: `Task ${index}` })));

    const board = await readBoard(workspaceRoot, storageRoot);
    assert.equal(board.cards.length, 12);
    assert.equal(new Set(board.cards.map(({ id }) => id)).size, 12);
});

test("keeps boards for different projects isolated in shared extension storage", async (t) => {
    const { workspaceRoot, storageRoot } = await createFixture(t);
    const secondWorkspace = path.join(path.dirname(workspaceRoot), "another-workspace");
    await mkdir(secondWorkspace);
    await addCard(workspaceRoot, storageRoot, { title: "Project one task" });

    assert.equal((await readBoard(workspaceRoot, storageRoot)).cards.length, 1);
    assert.deepEqual((await readBoard(secondWorkspace, storageRoot)).cards, []);
});

test("reports corrupt stored data without replacing it", async (t) => {
    const { workspaceRoot, storageRoot } = await createFixture(t);
    await readBoard(workspaceRoot, storageRoot);
    const [filename] = await readdir(storageRoot);
    const filePath = path.join(storageRoot, filename);
    await writeFile(filePath, '{"format":"unknown"}\n', "utf8");

    await assert.rejects(readBoard(workspaceRoot, storageRoot), { code: "corrupt_data" });
    assert.equal(await readFile(filePath, "utf8"), '{"format":"unknown"}\n');
});
