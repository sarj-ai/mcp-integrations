# Sarj AI

See your Sarj AI call history in Claude. This connector is read-only and has one tool, `listCalls`. It lists your organization's ended calls, newest first, with each call's status, direction, start and end times, and duration. You can filter by scenario, status or date.

The connector signs in with the read-only `calls:read` scope, the only scope it offers. Access follows the permissions of the connected Sarj organization.

## What the connector does not do

- It never places, schedules, cancels or changes calls, and it never speaks to anyone.
- It never returns phone numbers, transcripts, recordings, audio or anything said on a call. It returns only the timing and status of calls that have already ended.
- It cannot change any data in Sarj.

See [Sarj AI's privacy policy](https://sarj.ai/privacy) and [terms of service](https://sarj.ai/terms).
