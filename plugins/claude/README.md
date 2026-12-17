# Sarj AI

Review your organization's ended calls in Claude. The read-only connector has one tool, `listCalls`. Filter by scenario, status or creation time, then ask Claude to count the calls on a page or summarize their durations.

## Connect to Sarj AI

Add `https://platform-api.sarj.ai/api/v1/mcp/history` as a custom connector in Claude. Sign in as a Sarj Editor or organization admin with Reads enabled and approve only `calls:read`. Sarj uses this permission for other call data on other interfaces. This connector returns only the metadata below. See [Call history for Claude](https://platform-docs.sarj.ai/mcp-server#call-history-for-claude).

## What Claude receives

`listCalls` returns ended calls in your connected organization, newest by creation time first. Each page contains `calls` and `next_cursor`. The default is 5 calls and the limit is 1–20 per page. Pass `next_cursor` as `cursor` with the same filters to continue. A null cursor means there are no more pages.

Each call contains only its ID (`id`), status (`status`), direction (`direction`), creation time (`created_at`), start time (`started_at`), end time (`ended_at`) and duration in seconds (`duration`). Direction, start time and duration can be null.

The connector cannot place, schedule, cancel or change calls, speak to anyone, monitor live calls, record, play back or transcribe calls. It returns no phone numbers, transcripts, recordings, audio, analysis or call content.

See [Sarj AI's privacy policy](https://sarj.ai/privacy) and [terms of service](https://sarj.ai/terms).
