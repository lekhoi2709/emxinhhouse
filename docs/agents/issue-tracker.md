# Issue tracker: GitHub

Issues and specs live in GitHub Issues for lekhoi2709/emxinhhouse.
Use the gh CLI from this checkout.

## Operations

- Verify the target before creating issues:
  `gh repo view --json nameWithOwner`
- Create: `gh issue create --title "..." --body-file <path>`
- Read: `gh issue view <number> --json number,title,body,labels,comments`
- List: `gh issue list --state open --json number,title,labels`
- Comment: `gh issue comment <number> --body-file <path>`
- Apply or remove labels:
  `gh issue edit <number> --add-label "..." --remove-label "..."`
- Close: post the explanation as a comment, then run
  `gh issue close <number>`.

Use temporary files for multiline bodies.

When a skill says "publish to the issue tracker", create a GitHub issue.
When it says "fetch the relevant ticket", read the referenced GitHub issue.

## Relationships and dependencies

Use native GitHub sub-issues and issue dependencies when supported.
Otherwise, put `Part of #<parent>` and `Blocked by: #<number>` near
the top of the child issue body. Track children in the parent's task list.
An issue is unblocked when every blocker is closed.

## Pull requests as a triage surface

PRs as a request surface: no.

## Wayfinding operations

- Map: one issue labelled `wayfinder:map`, containing Notes,
  Decisions-so-far, and Fog.
- Children: linked sub-issues labelled `wayfinder:<type>`,
  where type is research, prototype, grilling, or task.
- Frontier: open children with no open blockers and no assignee,
  selected in map order.
- Claim: assign the issue to the driving developer before work.
- Resolve: comment with the answer, close the child, and append
  a short finding and link to the map's Decisions-so-far.
