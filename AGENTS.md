# n8n-nodes-turmite

n8n community nodes for Turmite, a self-hosted crypto payment gateway: the action node `Turmite` and the
webhook node `Turmite Trigger`. n8n verifies the package, so it follows
https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines: no run-time
dependencies, no environment variables or files in the nodes, texts in English, the n8n linter in strict mode.

- `nodes/Turmite/`: one file for each resource with its fields and operations. `api.ts` sends each request.
- `nodes/TurmiteTrigger/`: `signature.ts` checks a delivery, `event.ts` reads its two shapes, `history.ts` finds
  repeated and old events.
- API and webhooks: https://turmite.com/docs/api-reference/ and https://turmite.com/docs/webhooks/.
- `test/fixtures/signatures.json` is a copy of the vectors that Turmite tests its own signatures with.

## Test

```sh
npm ci
npm run format:check && npm run lint && npm test && npm run build
```

The end-to-end test runs the build in a real n8n against a real Turmite server in demo mode. It needs Docker on Linux
and the variables that `test/e2e.mjs` names. Run it for the oldest and the newest n8n that the README names:

```sh
sh test/run.sh 2.50.21 18110
```

## Release

Raise `version` in `package.json` and `package-lock.json` (`npm version --no-git-tag-version 1.0.1`), commit and push to
`main`. `.github/workflows/publish.yml` publishes a version that is not on npm yet, with provenance. Then run
`npx @n8n/scan-community-package n8n-nodes-turmite`, and submit the new version at https://creators.n8n.io/nodes.
