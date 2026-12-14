# Onboarding

This folder gets a new engineer from "I have a laptop" to "I ran the app and the tests".

## Day one

1. Read the root [`README.md`](../README.md).
2. Read [`../product/spec.md`](../product/spec.md) and [`../product/glossary.md`](../product/glossary.md).
3. Follow [`local-setup.md`](local-setup.md).
4. Run `npm run lint`, `npm run typecheck`, and `npm test`.
5. Read [`../architecture/README.md`](../architecture/README.md).
6. Read [`../../CONTRIBUTING.md`](../../CONTRIBUTING.md).
7. Pick a small issue and open a draft pull request.

## Day two to day five

- Read the area README for the code you will touch:
  - [`../../apps/mobile/README.md`](../../apps/mobile/README.md)
  - [`../../packages/core/README.md`](../../packages/core/README.md)
  - [`../../packages/ui/README.md`](../../packages/ui/README.md)
  - [`../../supabase/README.md`](../../supabase/README.md)
- Read [`../engineering/testing.md`](../engineering/testing.md).
- Read [`../engineering/handoff.md`](../engineering/handoff.md) to understand the current phase.
- Ask for a walkthrough of the capture flow and the sync flow.

## Ground rules

The non-negotiables are in [`../../CONTRIBUTING.md`](../../CONTRIBUTING.md) and [`../../AGENTS.md`](../../AGENTS.md). The two most important for a new engineer:

- Money is integer minor units plus an ISO currency code. No floats.
- Raw notification text is discarded after parsing and never leaves the device.

## Where to get help

- Product questions: start with [`../product/spec.md`](../product/spec.md).
- Architecture questions: start with [`../architecture/README.md`](../architecture/README.md).
- Current work: read [`../engineering/handoff.md`](../engineering/handoff.md).
- Environment problems: see the troubleshooting section in [`local-setup.md`](local-setup.md).
- Security questions: follow [`../../SECURITY.md`](../../SECURITY.md).
