# Progress: AlianHub Agents — bring in a skill from Claude Code

## Checklist

- [x] Harmit says OK to this plan and its previews
- [ ] The file reader, with tests
- [ ] The box, the list and the filled form, with tests
- [ ] Pictures of the built screens, matching the previews
- [ ] Docs

## Last step

Building the SKILL.md reader.

## Blockers

None.

## Log

### 2026-12-26
- Harmit: "Plan it", then "create Proper UI of all the screens and show me preview".
- Checked Claude Code's skill format in its docs and in the Agent Skills spec:
  - the header is optional;
  - `when_to_use` goes with the description;
  - the file has no size limit, only advice to stay under 500 lines.
- So many real skills will be longer than 4,000 characters. The plan flags them and keeps the limit. Longer skills are named as a task of their own.
- Drew every screen into the running app on the local demo: 11 previews in `resources/`. Preview 10 needed a real save, so a test skill, "Meeting notes", was saved in the demo and retired afterwards.
- Harmit: "Build it". Moved the task to active.
