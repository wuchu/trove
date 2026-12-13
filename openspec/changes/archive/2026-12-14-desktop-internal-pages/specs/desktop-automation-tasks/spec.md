# Spec Delta

## MODIFIED Requirements

### Requirement: Automation task surface

The desktop application SHALL provide the automation task surface at `trove://automations/`. Its page SHALL list automation tasks with name, prompt summary, provider and model, trigger summary, enabled switch, last run time and status, and actions to run now, open conversation, edit, and delete. Seeded default tasks SHALL appear as ordinary rows with the same controls except delete: the page SHALL identify them as defaults and SHALL NOT offer a delete action for them. The page SHALL provide a create flow. When no task exists, it SHALL show an empty state that explains how to create the first task; when defaults were seeded, they SHALL be listed instead of the empty state. Opening a task's conversation SHALL switch the chat to that task's thread. Task scheduling and execution SHALL remain backend-owned and SHALL NOT depend on the page being open.

#### Scenario: List tasks

- **WHEN** the user opens `trove://automations/`
- **THEN** every persisted task, including seeded defaults, SHALL be listed with its trigger summary and last run status
- **AND** disabled tasks SHALL be visually distinguishable

#### Scenario: Protected row actions

- **WHEN** the automations page renders a seeded default task
- **THEN** the row SHALL show a default marker
- **AND** it SHALL NOT offer a delete action
- **AND** run now, open conversation, edit, rename, and disable SHALL remain available

#### Scenario: Run now

- **WHEN** the user activates run now on an enabled task
- **THEN** a turn SHALL be created in the task thread
- **AND** the task's last run status SHALL update without a manual refresh

#### Scenario: Open conversation

- **WHEN** the user opens a task's conversation
- **THEN** the chat SHALL switch to the task's thread
- **AND** the chat panel SHALL be shown

#### Scenario: Empty state

- **WHEN** no automation task exists because seeding has not run
- **THEN** the page SHALL show an empty state that explains how to create the first task

#### Scenario: Page closed during a run

- **WHEN** the user closes the automations tab while a task is running
- **THEN** the run SHALL continue in the backend
- **AND** reopening the page SHALL show the current status and result

#### Scenario: Multiple instances share backend state

- **WHEN** two automations tabs are open
- **THEN** both SHALL show the same backend task list and status
- **AND** an action taken in one SHALL be reflected in the other
