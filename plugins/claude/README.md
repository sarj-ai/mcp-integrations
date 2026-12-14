# Sarj AI

Sarj AI provides Arabic voice AI agents, including Saudi Najdi voices. This connector is read-only. It can find recent calls, show their status, duration, and outcomes, read available transcript text, and review post-call analysis.

The connector signs in with the read-only `calls:read` scope. Its tools are `listCalls`, `getCall`, `getCallTranscript`, and `getCallAnalysis`. It cannot place, schedule, cancel, or reschedule calls, and it never speaks to anyone. Access follows the permissions of the connected Sarj organization.

## Recordings and transcripts of other people

The connector reads records of calls that the organization's Sarj voice agents have already handled. Sarj records and transcribes those calls. Recordings and transcripts are stored in the organization's Sarj account and are visible only to authorized users in that organization.

The connector never returns audio or recording links. It returns available transcript text, which can include what the other person on the call said. The connector does not notify that person when their transcript is read. Whether a call opened with an AI or recording notice depends on how the organization configured its agent.

Organizations are responsible for giving the people they call any notice the law requires and for calling only people they have a lawful basis to contact. See [Sarj AI's privacy policy](https://sarj.ai/privacy) and [terms of service](https://sarj.ai/terms).
