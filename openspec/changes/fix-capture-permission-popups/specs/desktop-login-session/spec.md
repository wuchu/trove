# Spec Delta

## MODIFIED Requirements

### Requirement: Session data control

The application SHALL let the user clear site data for the shared web identity and SHALL NOT write credentials or cookie values to logs.

#### Scenario: Clear site data
- **WHEN** the user requests clearing site data
- **THEN** the application SHALL clear cookies, local storage, and IndexedDB for the shared web identity
- **AND** it SHALL clear the stored site permission decisions for the active profile
- **AND** it SHALL require an explicit confirmation

#### Scenario: Diagnostics logging
- **WHEN** the application writes capture or agent diagnostics
- **THEN** logs SHALL NOT contain password values or raw cookie values
