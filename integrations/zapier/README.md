# Sarj AI for Zapier

Private integration candidate for existing Sarj organizations. New Call polls the latest 100 call records. It detects creation, including queued calls; it does not indicate completion or report readiness. More than 100 new records between polls can exceed that window. The call searches explicitly retrieve a selected call, available transcript or analysis; pending data remains pending. No telephone call is placed by this integration.

Connect an organization-scoped key with only `calls:read`, choosing Production, Dev or Preview to match its issuing environment. Keys use Zapier’s password authentication field. The integration sends GET requests only to the fixed first-party API host for that environment. Trigger outputs contain call metadata and an authorized dashboard link. Searches can transfer confidential call content to Zapier and subsequent Zap steps; choose permitted data and destinations.

With Node.js 22, run `make setup`, `make check`, then `make package`. Tests use synthetic HTTP. No account, production credential, active Zap or public listing is created by these commands.

Before registration, inspect the existing Zapier developer inventory and reuse any existing Sarj app. Normal owner authentication, the Platform Agreement, a consenting isolated live test and final publication approval remain separate. Do not send invitations or turn on external actions without authorization. Registration/private deployment does not establish public directory approval.

An instant call-completed or report-ready trigger needs public webhook subscription and unsubscription endpoints in Sarj. The current public API does not expose them. A manually pasted static webhook could be used privately, but Zapier does not permit that model for public integrations. This candidate therefore has no completion trigger.

[Support](https://sarj.ai/contact) · [Privacy](https://sarj.ai/privacy) · [Terms](https://sarj.ai/terms)
