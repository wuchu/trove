# Spec Delta

## ADDED Requirements

### Requirement: State publishing is quiesced during quit

Once application shutdown begins tearing down persistent storage, the shell SHALL stop publishing tab, copilot, and window state, and SHALL NOT query history or chat storage from asynchronous web content events. Quitting SHALL therefore complete without an uncaught-exception dialog caused by closed storage.

#### Scenario: Late tab event after storage teardown

- **GIVEN** the application is quitting and its chat/history storage has been closed
- **WHEN** an asynchronous WebContents event (such as a stopped load or destroyed view) fires a state publish
- **THEN** the publish SHALL be ignored without querying storage
- **AND** no error dialog SHALL appear

#### Scenario: Copilot state reads during quit

- **WHEN** a copilot state broadcast is requested after quit-time storage teardown started
- **THEN** the broadcast SHALL be skipped
- **AND** chat storage SHALL not be read

#### Scenario: Publishing stays live before teardown

- **GIVEN** the user pressed quit but storage teardown has not started
- **WHEN** tabs or page loads update while shutdown work is still running
- **THEN** state publishing SHALL continue normally
