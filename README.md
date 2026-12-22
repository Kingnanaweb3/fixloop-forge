# fixloop

your shop breaks. a ticket shows up saying checkout is down. now somebody has to open the repo and look through every commit from the last few hours to find the one that did it.

fixloop does that part for you.

it reads the jira ticket, scores the recent commits in your repo, and tells you which one most likely broke things. then it opens a revert pull request for that commit.

it never merges anything. a person does that.

## the idea

think of a doctor and a patient.

the ticket is the symptom. the commits are everything the patient ate today. a good doctor does not guess. they line up what was eaten, check the timing, and say it was probably this one, and here is why.

fixloop works the same way. every answer comes with the reasons behind it, written out in plain words on the ticket itself.

## how it picks the commit

there is no model in the scoring. no ai, no guessing. it is just points, and every point carries a reason you can read.

the error in the ticket names a file this commit changed. up to 50 points.

the commit changed files in the area the ticket talks about, like checkout or login. 10 points each, 30 at most.

the commit message mentions that same area. 5 points each, 15 at most.

the commit landed in the 6 hours before the incident. 20 points. if it landed between 6 and 24 hours before, 10 points. if it landed after the incident started, nothing at all, because it cannot be the cause. if every commit is older than a day, the last one to change the broken file gets 10 points.

the commit touched config, env files or dependencies. 10 points.

the commit was big, over 100 lines. 5 points.

the commit only touched docs, tests or styles. minus 30, because those almost never take a shop down.

if the top score comes out under 25, fixloop says it has no clear suspect instead of making something up.

### more on that first rule

the file match is the strongest clue there is, but it needs care.

say a commit changed one file and that file is the one named in the error. that is a real clue.

now say the very first commit in the repo added the whole shop at once. it touched that file too. but it touched everything else as well, so it is not a clue, it is just noise.

so the points get cut based on how focused the commit was. half the weight is for matching the file. the other half is for not having touched half the shop while doing it.

## the safety check

before fixloop opens a revert, it checks whether any newer commit touched the same files.

think of pulling a brick out of a wall. if nobody built on top of that brick, you can pull it out and the wall stays up. if somebody did, pulling it out brings things down with it.

so if a newer commit touched those files, fixloop refuses, and names the commit that got in the way. you see that on the panel instead of a button.

## what it never does

it never merges. the pull request sits there until a person reads it and decides.

it never invents code. a revert puts the files back the way they were before that commit, nothing more.

it never shows your token. the token lives in forge secret storage. the settings page only ever knows whether a token exists, not what it is.

## setting it up

1. install the app on your jira site.
2. open jira settings, go to apps, then fixloop settings.
3. fill in the repo owner, the repo name and the branch.
4. put in a github token that can read contents and write pull requests.
5. save.

then open any ticket that has an error in it. the panel shows up on the ticket.

## try it yourself, about 5 minutes

you need a jira cloud site where you are an admin, and a github account.

1. install fixloop with the installation link.
2. fork https://github.com/Kingnanaweb3/fixloop-demo-shop to your own github. keep the main branch only.
3. on github, make a fine grained token for that fork. give it read and write on contents, and read and write on pull requests.
4. in jira, open settings, then marketplace apps, then fixloop settings. put in your github username, fixloop-demo-shop, main, 40 orders an hour, and the token. save.
5. make a new bug ticket. title: `Checkout broken, totals show NaN`. description: `TypeError at src/checkout/total.js:7 total.toFixed is not a function`
6. on the ticket, click the apps button under the title and pick fixloop. the panel opens with the top suspect, which is the price rounding commit.
7. click open revert pr, then look at the pull request on your fork.
8. to ask in chat, open rovo, switch to the fixloop agent, and ask which commit broke your ticket.

the commits get older every day, so your score will read 80 and not the 90 in the video. the suspect is the same.

## running the tests

the scoring and the safety check both run on their own, with no network, so you can check them in a second.

```
node test/suspects.test.mjs
node test/revert.test.mjs
```

## how it is put together

`src/suspects.js` does the scoring. pure logic, no network, so it can be tested on its own.

`src/revert.js` does the safety check and builds the revert.

`src/github.js` is the only file that talks to github.

`src/jira.js` reads the ticket.

`src/settings.js` keeps the settings, and keeps the token in secret storage.

`src/index.js` is one path for the panel, the rovo agent and any trigger, so there is no second copy of the logic sitting around waiting to drift.

## the demo shop

there is a small shop repo used for testing, with real commits and two real bugs planted in it.

https://github.com/Kingnanaweb3/fixloop-demo-shop

## built for

codegeist 2026, on atlassian forge, with jira.
