const boardElement = document.querySelector("#board");
const statusElement = document.querySelector("#status");
const formElement = document.querySelector("#add-card-form");
const columnNames = new Map([
    ["backlog", "Backlog"],
    ["in_progress", "In progress"],
    ["done", "Done"],
]);

function setStatus(message, isError = false) {
    statusElement.textContent = message;
    statusElement.dataset.error = String(isError);
}

async function request(path, options) {
    const response = await fetch(path, {
        ...options,
        headers: {
            ...(options?.body ? { "Content-Type": "application/json" } : {}),
            ...options?.headers,
        },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    return result;
}

function createCard(card) {
    const article = document.createElement("article");
    article.className = "card";

    const title = document.createElement("h3");
    title.textContent = card.title;
    article.append(title);

    if (card.description) {
        const description = document.createElement("p");
        description.className = "card-description";
        description.textContent = card.description;
        article.append(description);
    }

    const controls = document.createElement("div");
    controls.className = "card-controls";

    const label = document.createElement("label");
    label.textContent = "Move to";
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Move ${card.title} to`);
    for (const [value, name] of columnNames) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = name;
        option.selected = card.column === value;
        select.append(option);
    }
    label.append(select);

    const moveButton = document.createElement("button");
    moveButton.type = "button";
    moveButton.textContent = "Move";
    moveButton.addEventListener("click", async () => {
        try {
            await request(`/api/cards/${encodeURIComponent(card.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ column: select.value }),
            });
            await loadBoard();
            setStatus(`Moved "${card.title}" to ${columnNames.get(select.value)}.`);
        } catch (error) {
            setStatus(error.message, true);
        }
    });

    const deleteButton = document.createElement("button");
    deleteButton.className = "delete-button";
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.setAttribute("aria-label", `Delete ${card.title}`);
    deleteButton.addEventListener("click", async () => {
        try {
            await request(`/api/cards/${encodeURIComponent(card.id)}`, { method: "DELETE" });
            await loadBoard();
            setStatus(`Deleted "${card.title}".`);
        } catch (error) {
            setStatus(error.message, true);
        }
    });

    controls.append(label, moveButton, deleteButton);
    article.append(controls);
    return article;
}

function renderBoard(board) {
    boardElement.replaceChildren();
    for (const column of board.columns) {
        const section = document.createElement("section");
        section.className = "column";
        section.setAttribute("aria-labelledby", `column-${column.id}`);

        const header = document.createElement("header");
        header.className = "column-header";
        const heading = document.createElement("h2");
        heading.id = `column-${column.id}`;
        heading.textContent = column.title;
        const cards = board.cards.filter((card) => card.column === column.id);
        const count = document.createElement("span");
        count.className = "count";
        count.setAttribute("aria-label", `${cards.length} cards`);
        count.textContent = String(cards.length);
        header.append(heading, count);

        const list = document.createElement("div");
        list.className = "cards";
        if (cards.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty";
            empty.textContent = "No cards yet";
            list.append(empty);
        } else {
            for (const card of cards) list.append(createCard(card));
        }

        section.append(header, list);
        boardElement.append(section);
    }
}

async function loadBoard() {
    const board = await request("/api/board");
    renderBoard(board);
    return board;
}

formElement.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(formElement);
    const title = formData.get("title");
    const description = formData.get("description");
    const column = formData.get("column");
    try {
        await request("/api/cards", {
            method: "POST",
            body: JSON.stringify({ title, description, column }),
        });
        formElement.reset();
        await loadBoard();
        setStatus(`Added "${title}" to ${columnNames.get(column)}.`);
        formElement.elements.title.focus();
    } catch (error) {
        setStatus(error.message, true);
    }
});

loadBoard()
    .then((board) => setStatus(`${board.cards.length} cards on this project's board.`))
    .catch((error) => setStatus(error.message, true));
