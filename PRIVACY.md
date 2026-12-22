# Fixloop privacy policy

Last updated: 22 December 2026

## What Fixloop reads

When you open Fixloop on a Jira ticket, or ask the Fixloop agent about one, it reads the ticket title, description and created date. It also reads the last 30 commits of the GitHub repository your admin chose, including commit messages, author names, dates and changed files.

It uses this to rank the commits. It does not save the ticket or the commits.

## What Fixloop stores

Only the settings your Jira admin enters: the repository owner, repository name, branch, orders an hour, and a GitHub access token. They are kept in Atlassian Forge storage. The token is kept in Forge secret storage and is never shown again.

## What Fixloop sends

Fixloop talks to the GitHub API to read commits. When someone asks for a revert, it creates a branch, a commit and a pull request in your repository. The pull request includes the Jira ticket key and the reasons for the score, which can include words and file names from the ticket.

It also adds a comment with the pull request link to the Jira ticket.

If you use the Fixloop agent in Rovo, the results are handled by Atlassian Rovo under Atlassian's own terms.

## What Fixloop does not do

The developer does not run a separate server or database for Fixloop. There are no ads and no trackers, and your data is not sold.

## App logs

Atlassian Forge records technical logs when the app runs, such as errors. The developer uses them only to fix problems. Fixloop does not write your ticket text or your token to the logs. A site admin can turn off log access at admin.atlassian.com.

## Removing your data

Uninstall Fixloop from your Jira site. Stored settings are then handled under Atlassian's Forge data rules. You should also delete the access token in your GitHub settings.

## Questions

Open an issue at https://github.com/Kingnanaweb3/fixloop-forge/issues
