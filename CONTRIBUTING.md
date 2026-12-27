# Contributing

```bash
npm install
npm test
npm run typecheck
```

- Delivery behaviour belongs in `packages/core`, which has no I/O. Add a test with any rule change.
- Records are described once, in `apps/server/src/lib/resources.ts`. The schema, API, MCP tools and forms follow from it.
- Keep dependencies few.
