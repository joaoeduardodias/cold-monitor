# C# Collector Implementation Plan

**Goal** Replace the Windows agent while preserving API compatibility and pending measurements.
**Architecture** A portable .NET 8 library owns acquisition and delivery. WinForms owns the tray, user interaction and Windows credential protection.
**Stack** C#, HttpClient, ClientWebSocket, DPAPI, xUnit, NSIS.
**Contracts** See apps/collector/README.md and apps/api/src/utils/websocket/schemas/agent.ts.

Work under apps/collector/native. Preserve the existing Electron workspace and keep deployment separate from development.

- [x] Write Tests for Sitrad samples, commands, activation, cancellation and tenant isolation. Run dotnet test Tests and verify missing behaviors.
- [x] Implement Core acquisition and atomic JSON storage. Verify restart and exact acknowledgement.
- [x] Connect Core to a local HTTP/WebSocket fixture. Verify authentication precedes delivery and commands.
- [x] Wire Desktop, build a Windows installer and verify the native build and repository suites.
- [x] Test the Windows collector core against live Sitrad readings and an isolated local API. Copy the activation token and stop password from the organization settings in Chromium. Verify single use, organization isolation, stop credentials, dashboard delivery and queue recovery after a forced disconnect.
- [ ] Before rollout, drain Electron, stop it, activate one Windows pilot and verify live readings and stop protection. Keep the previous installation and data for rollback.
