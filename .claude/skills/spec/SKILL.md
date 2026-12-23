---
name: spec
description: Use before building a new app, game or large feature, or when the user asks to be interviewed first. Asks questions until the requirements are complete, then writes a spec for approval. No code until it is approved.
---

# Spec

## 1. Prepare
Read the request, the existing code and any earlier spec. Never ask what they already answer.

## 2. Interview
Ask in Vietnamese, in rounds of up to 4 questions, most important first. Offer choices and
mark the one you recommend. Use later rounds to follow up on the answers.

Cover each area that applies:
- Goal: who uses it, what problem it solves, what success looks like
- Scope: must have, nice to have, explicitly not included
- Flow: what the user does from opening it to finishing
- Screens and controls: device, layout, style, language
- Data: what is saved, where, and who can see it
- Rules: limits, calculations, permissions, prices or rewards
- Edge cases: empty, wrong input, offline, two people at once
- Constraints: budget, hosting, deadline, technology

Point out contradictions and costly choices. If the user does not know, propose a default
and record it as an assumption.

## 3. Know when to stop
Stop when another developer could build it without guessing about anything that would be
costly to change. Do not ask about details that are easy to change later. If the user says
to stop, use defaults for the rest.

## 4. Write the spec
Save it as `docs/specs/<name>.md` in the project:
- Goal and users
- In scope / out of scope
- User flow
- Requirements, numbered R1, R2, ... each one testable
- Data and rules
- Edge cases
- Assumptions
- Done checks, each linked to a requirement
- Build order, in small parts

## 5. Approve
Show a short summary in Vietnamese, with the assumptions listed clearly. Wait for the user to
approve. Then use the `plan` skill for the first part only.

If requirements change later, update the spec before the code.
