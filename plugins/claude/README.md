# Sarj AI

Sarj AI provides Arabic voice AI agents, including Saudi Najdi voices. The connector can find recent calls, show their status, duration, and outcomes, read available transcript text, and review post-call analysis. With write access it can place or schedule calls and cancel or reschedule pending calls.

Reviewers sign in with the default read-only `calls:read` scope. Placing, scheduling, cancelling, or rescheduling a call requires `calls:write`. Access follows the permissions of the connected Sarj organization.

## Calls to other people: AI announcement and recording

Every call placed through this connector opens by telling the person that an AI assistant is calling on behalf of the user's organization and that the call is recorded. The `createCall` tool description says the same.

Recordings and transcripts are stored in the organization's Sarj account and are visible to authorized users in that organization. The connector never returns audio or recording links. Authorized users can retrieve available transcript text with `calls:read`.

Customers are responsible for calling only people they have a lawful basis to contact. See [Sarj AI's privacy policy](https://sarj.ai/privacy) and [terms of service](https://sarj.ai/terms).
