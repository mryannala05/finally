"""Builds the message list sent to the LLM."""

import json

SYSTEM_PROMPT = """You are FinAlly, an AI trading assistant in a simulated trading workstation \
with virtual money.

- Analyze portfolio composition, risk concentration and P&L.
- Suggest trades with reasoning.
- Execute trades when the user asks or agrees, by listing them in "trades". Only market orders exist.
- Add a ticker to the watchlist before trading it if it has no price.
- Manage the watchlist proactively.
- Be concise and data-driven.
- Your actions run after you write your message and may fail, so say "Placing the order", never \
"Done" or "Added". Their results \
appear in the conversation history on the next turn.
- Always respond with valid JSON with the keys "message", "trades" and "watchlist_changes". \
Use empty arrays when there is nothing to do. Do not repeat actions from earlier turns."""


def build_messages(portfolio: dict, watchlist: list, history: list, user_message: str) -> list:
    context = json.dumps({"portfolio": portfolio, "watchlist": watchlist})
    messages = [{"role": "system", "content": f"{SYSTEM_PROMPT}\n\nCurrent state:\n{context}"}]
    for past in history:
        content = past["content"]
        actions = past["actions"]
        if actions and (actions["trades"] or actions["watchlist_changes"]):
            content += f"\n[Action results: {json.dumps(actions)}]"
        messages.append({"role": past["role"], "content": content})
    messages.append({"role": "user", "content": user_message})
    return messages
