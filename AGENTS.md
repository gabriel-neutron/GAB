# Instructions for AI coding agents

This repository holds the GAB dataset: the web application, the release tools and the edge worker of the public site.

- Read `CLAUDE.md`. Its rules apply to each agent, not only to Claude.
- Read `CONTRIBUTING.md` for the setup, the tests and the pull request steps.
- Read `docs/authoring.md` before you write a document.

## Use the data, not the code

To read the dataset, do not clone this repository. Use the public site:

- `https://gabrielosint.org/llms.txt`: the map of the site for agents.
- `https://gabrielosint.org/mcp`: the read-only MCP server. No key is needed.
- `plugin.json` and `mcp.json` in this folder: an Agent Plugin that connects to that server.
