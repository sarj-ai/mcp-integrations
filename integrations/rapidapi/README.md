# Sarj AI Call Analytics for RapidAPI

`openapi.json` describes four existing Sarj API reads: list calls, get a call, get
an available transcript, and get post-call analysis. It is a curated subset of
the [public API definition](https://platform-docs.sarj.ai/api-reference/openapi.json),
with only reachable response schemas. It contains no customer records, credentials,
or example payloads. It does not add backend endpoints.

## Access

An existing Sarj organization account and an organization-scoped `calls:read`
credential are required. List, transcript and analysis access must also be enabled
for the organization and may require pilot eligibility. Contact
engineering@sarj.ai for access. Installing an integration or subscribing through
RapidAPI does not enable Sarj features. Existing Sarj service terms and billing
apply.

The imported HTTP Bearer scheme asks each consumer for their own Sarj credential.
There is no shared provider API key. RapidAPI may route authenticated requests
through its infrastructure; review its data-handling policies before submitting
credentials or call contents. Keep keys and unredacted responses out of public
examples, logs and support tickets.

Start with `GET /calls?limit=1`, then use the returned call ID for the other reads.
Pagination is explicit. Transcript and analysis availability depends on processing
and organization features. A denied or unavailable read remains an error.

## Publishing

Import this definition into the owner-managed RapidAPI Studio project. Preserve
HTTP Bearer authentication on every endpoint, configure the existing Sarj API
base URL, and enrich the Hub listing with the official logo and account/access
requirements. No reviewer credential is included in this repository.

The listing uses `assets/rapidapi-icon.png`, the existing 180px first-party website touch icon, to meet the Hub image-size limit.

The source definition alone is not a RapidAPI listing or an approval claim.

- [Sarj AI](https://sarj.ai)
- [API and MCP documentation](https://platform-docs.sarj.ai/mcp-server)
- [Privacy](https://sarj.ai/privacy)
- [Terms](https://sarj.ai/terms)
- Support: engineering@sarj.ai
