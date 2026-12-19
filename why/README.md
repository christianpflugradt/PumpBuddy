# Why

PumpBuddy is a self-hosted workout tracker: a web renderer, a Rust backend and a PostgreSQL database. This directory specifies its intended behavior, the reasoning behind deliberate choices, and the responsibilities and interface obligations that guide changes.

The [Why specification](https://github.com/why-first/why/tree/main/spec) defines the artifact formats. [repository.yaml](repository.yaml) declares the checkout identity and the locations of source, tests and documentation. Requirements and decisions have permanent IDs. Tests cite the requirements their assertions exercise using `@verifies`.

## Components

Components follow the layers of the code, because the Rust dependency check assigns whole top-level modules to one component. Requirement areas carry the capabilities that cut across the layers.

- Backend: [API boundary](components/COMP-0001.yaml), [application services](components/COMP-0002.yaml), [persistence](components/COMP-0003.yaml), [domain model](components/COMP-0004.yaml) and [workout calculations](components/COMP-0005.yaml).
- Renderer: [shell and navigation](components/COMP-0006.yaml), [workout session UI](components/COMP-0007.yaml), [insights and browsing UI](components/COMP-0008.yaml), [configurator UI](components/COMP-0009.yaml) and [workout model and API client](components/COMP-0010.yaml).
- Container images, compose topologies and the database schema own no component, because they are not compiled code. Requirements in the `delivery` area and the release contract cover them.

## Requirement areas

| Area | Covers |
|---|---|
| `access` | Access keys, sessions, profile and preferences |
| `workout` | Starting, running, resuming, cancelling and completing a workout |
| `progression` | Performance scores, baselines, progress ratios and performance tones |
| `suggestions` | Suggested sets: history scope, progression rules, load profile mapping and next-set order |
| `insights` | History, workout detail, progress and drill-downs |
| `catalog` | Exercises, variants, gyms, stations, load profiles and training plans |
| `interface` | Renderer behavior, navigation, input handling and usability |
| `contract` | The HTTP API between renderer and backend |
| `storage` | Schema, transactions and durability |
| `security` | Topology, secrets and protection of user data |
| `delivery` | Images, compose topologies and releases |
| `engineering` | Architecture rules, quality gates and test strategy |

## Maintain Why

State independently testable product obligations in separate requirements. Add or refine the relevant requirements and record significant decisions with their rationale as the product evolves. Update affected Why artifacts, tests, test citations and user documentation together.

Behavior, decisions, engineering rules, the domain vocabulary and the HTTP contract live in Why. The database schema is defined by the migrations in `backend/migrations`.
