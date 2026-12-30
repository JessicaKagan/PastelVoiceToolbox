# Contributing to Pastel

Thank you for your interest in contributing to Pastel! As of 12/30/2026, Pastel is still in early stages and primarily owner driven, so the policies described here are provisional and admittedly pretty ad-hoc. Make sure you've studied the [README](README.md) first before delving in here.

## Expectations
First, above all else - contributors to Pastel must respect the software's users and other contributors. This is particularly important considering the project's initial context; for all the noise I've made about voice training being for everyone, the initial development priority has been on creating tools for the trans community. We've been through a lot in the last few years, so if you hold any malice towards us in your heart... maybe look for a different project to work on? 🫩 This in particular is a load-bearing policy; if explicit trans solidarity **ever** disappears from Pastel, then what remains is an abomination wearing the skin of this software, to be harrowed with fire and banished into the outer darkness.

More generally (and, uh, positively), Pastel is looking for contributors who play nice with other contributors. This is a heavily spec and issue driven project; it's important that you do the work of understanding and communicating what you want to change, and that you work to ensure that other contributors don't have to strain too hard simply to understand what you're up to. That being said, the policy is still pretty loose at this time. Bugfixes and clearly scoped feature improvements are more likely to make it in than (for instance) rewriting the entire app in Rust as an agent flex.

As a corollary, If something doesn't make sense or you otherwise are looking for guidance, please ask for clarification! Until such time as more infrastructure gets set up, issue and project discussion is likely the way to go here.

## Development conventions

At a high level, if you want to make a contribution to Pastel - either open up an issue (or take one from the board), follow the templates, draft a spec as appropriate, and submit your PR. In addition to using the ticket/spec processes, make sure your code changes include automated test changes as appropriate, and that they've been linted and type-checked. 

Note that Pastel is currently maintained by a single developer, who gets the final say on what's merged in. Reviews may take some time, especially for more complex changes.

For a more detailed look at procedures, see the PM [guidelines](plans/pm-guidelines.md) and (if you're going to use AI-assisted coding tools) the [AGENTS](AGENTS.md) file.

See the following READMEs for more details about the architecture of Pastel:
* [Frontend](frontend/README.md)
* [Backend](backend/README.md)
* [E2E Testing](e2e/README.md)
* [Deployment](infra/README.md)