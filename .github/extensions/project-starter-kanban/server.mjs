import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { addCard, deleteCard, moveCard, readBoard } from "./board.mjs";

const MAX_BODY_BYTES = 8 * 1024;
const assets = new Map([
    ["/", { file: new URL("./index.html", import.meta.url), type: "text/html; charset=utf-8" }],
    ["/board.css", { file: new URL("./board.css", import.meta.url), type: "text/css; charset=utf-8" }],
    ["/board.js", { file: new URL("./board.js", import.meta.url), type: "text/javascript; charset=utf-8" }],
]);

function sendJson(response, statusCode, value) {
    response.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    });
    response.end(JSON.stringify(value));
}

function responseStatus(error) {
    if (error?.code === "invalid_input") return 400;
    if (error?.code === "not_found") return 404;
    return 500;
}

function responseMessage(error) {
    return responseStatus(error) === 500
        ? "The Kanban board could not be read or saved."
        : error.message;
}

async function readJson(request) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
        const error = new Error("Send the card details as JSON.");
        error.code = "invalid_input";
        throw error;
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > MAX_BODY_BYTES) {
            const error = new Error("The request body is too large.");
            error.code = "invalid_input";
            throw error;
        }
        chunks.push(chunk);
    }
    let value;
    try {
        value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        const error = new Error("The request body must be valid JSON.");
        error.code = "invalid_input";
        throw error;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        const error = new Error("The request body must be a JSON object.");
        error.code = "invalid_input";
        throw error;
    }
    return value;
}

function validateCardPath(pathname) {
    const match = /^\/api\/cards\/([0-9a-f-]{36})$/i.exec(pathname);
    if (!match) {
        const error = new Error("That Kanban card does not exist.");
        error.code = "not_found";
        throw error;
    }
    return match[1];
}

async function handleRequest(request, response, workspaceRoot, storageRoot) {
    try {
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        if (request.method === "GET" && assets.has(url.pathname)) {
            const asset = assets.get(url.pathname);
            const content = await readFile(asset.file);
            response.writeHead(200, {
                "Content-Type": asset.type,
                "Cache-Control": "no-store",
                "Content-Security-Policy": "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
            });
            response.end(content);
            return;
        }
        if (request.method === "GET" && url.pathname === "/api/board") {
            sendJson(response, 200, await readBoard(workspaceRoot, storageRoot));
            return;
        }
        if (request.method === "POST" && url.pathname === "/api/cards") {
            sendJson(response, 201, await addCard(workspaceRoot, storageRoot, await readJson(request)));
            return;
        }
        if (request.method === "PATCH" && /^\/api\/cards\//.test(url.pathname)) {
            const cardId = validateCardPath(url.pathname);
            const input = await readJson(request);
            if (Object.keys(input).some((key) => key !== "column")) {
                const error = new Error("The request contains unsupported fields.");
                error.code = "invalid_input";
                throw error;
            }
            sendJson(response, 200, await moveCard(workspaceRoot, storageRoot, { cardId, column: input.column }));
            return;
        }
        if (request.method === "DELETE" && /^\/api\/cards\//.test(url.pathname)) {
            sendJson(response, 200, await deleteCard(workspaceRoot, storageRoot, {
                cardId: validateCardPath(url.pathname),
            }));
            return;
        }
        sendJson(response, 404, { error: "Not found." });
    } catch (error) {
        if (response.headersSent) {
            response.destroy();
        } else {
            sendJson(response, responseStatus(error), { error: responseMessage(error) });
        }
    }
}

export async function startBoardServer(workspaceRoot, storageRoot) {
    const server = createServer((request, response) => {
        void handleRequest(request, response, workspaceRoot, storageRoot);
    });
    await new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        server.once("error", onError);
        server.listen(0, "127.0.0.1", () => {
            server.off("error", onError);
            resolve();
        });
    });
    const address = server.address();
    if (!address || typeof address === "string") {
        await new Promise((resolve) => server.close(resolve));
        throw new Error("The Kanban board server did not bind to a TCP port.");
    }
    return { server, url: `http://127.0.0.1:${address.port}/` };
}
