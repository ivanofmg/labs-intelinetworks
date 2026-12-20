---
title: "SSH brute force, end to end: what fired and what stayed quiet"
description: "I point a brute-force tool at the lab's edge and follow it into the SIEM — the rule that fired, the one that didn't, and the slow attack that walks past both."
lang: "en"
pubDate: 2026-12-21
draft: true
translationKey: "ssh-brute-force-end-to-end"
series: "Field Notes"
part: 2
tags: ["wazuh", "ssh", "detection", "siem", "brute force"]
---

Last time I explained why everything here is rebuilt in an isolated lab. This is the first time it pays off: I'm going to attack a box, watch the SIEM react, and then show you the attack that makes the SIEM say nothing at all.

The target is a stand-in for the kind of shop I actually work with — call it **Meridian**, a fictitious three-person logistics operator with one Linux server reachable over SSH because someone, years ago, needed remote access and never took it away. Everything below runs on fresh `10.20.0.0/24` lab ranges with synthetic accounts. None of it touches a real network.

## The setup

Four machines, all disposable:

- **edge** — pfSense at the border.
- **srv01** — Ubuntu 24.04, OpenSSH exposed, running the Wazuh agent.
- **siem01** — Wazuh manager and indexer.
- **kali** — the attacker, living on its own VLAN so I can treat it as "outside."

The agent on `srv01` ships `/var/log/auth.log` to the manager. That's the whole detection pipeline for today: host log in, decoder, rules, alert.

<figure>
  <img src="/blog/ssh-brute-force/topology.svg" alt="Lab topology: attacker to pfSense to srv01, with srv01 shipping auth.log to the Wazuh SIEM" />
  <figcaption>The lab — the attacker comes in through the edge; the agent ships logs to the SIEM.</figcaption>
</figure>

## The attack

From Kali, a plain dictionary attack against SSH:

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 4
```

One username, a thousand passwords, four threads. This is the loud version on purpose — it's what an opportunistic bot does, and it's the baseline every detection should catch.

## What it leaves behind

On `srv01`, `auth.log` fills with two shapes of line:

```text
Failed password for deploy from 10.20.9.10 port 54122 ssh2
Failed password for invalid user admin from 10.20.9.10 port 54140 ssh2
```

That's the raw material. The SIEM never sees "a brute force" — it sees a stream of failures and has to decide when a stream becomes an incident.

## What fired

Wazuh's sshd decoder tags each line, and the stock ruleset reacts in two stages:

- Each individual failure matches a **low-level rule** — `5710` for an invalid user, `5716` for a failed password. Both are level 5. On their own they raise **no alert**; if they did, every typo on every server would page you.
- Once the failures pile up, the aggregate rule **`5720` — "Multiple authentication failures"** fires at level 10. In the stock rule that's eight failures inside two minutes.

That level-10 event is the one that actually reaches the dashboard:

```json
{
  "rule": { "id": "5720", "level": 10,
            "description": "sshd: Multiple authentication failures." },
  "data": { "srcip": "10.20.9.10", "srcuser": "deploy" },
  "agent": { "name": "srv01" }
}
```

<div class="figure-placeholder">
  <span class="ph-tag">Your screenshot</span>
  <div class="ph-text">The 5720 alert in the Wazuh dashboard, from your own lab run — capture it and drop it in here before publishing.</div>
</div>

Loud attack, clean detection. If I stopped here it would look like the SIEM has SSH covered. It doesn't.

## What stayed quiet

I reset the lab and run the same attack with one change — I slow it down:

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 1 -W 45
```

One thread, a 45-second wait between attempts. Every failure still lands in `auth.log`. Every failure still matches rule `5716`. But the aggregate rule counts failures **inside a window** — eight in two minutes — and at one attempt every 45 seconds that window never fills. `5720` never fires.

The result: a thousand password guesses, zero alerts. The dashboard stays green while the attack runs for hours. This is the part my offensive background makes obvious — the first thing you do against a frequency rule is get under its frequency. The threshold that stops the bot is a published number, and a patient attacker just stays below it.

<figure>
  <img src="/blog/ssh-brute-force/window.svg" alt="Two timelines: a fast attack fills the two-minute window and triggers rule 5720; a slow attack stays under the threshold and raises no alert" />
  <figcaption>Same thousand guesses. The frequency window only ever sees "too many, too fast."</figcaption>
</figure>

<div class="callout">A frequency rule answers "too many, too fast?" It cannot answer "too many, ever?" Those are different questions, and the slow attack lives in the gap between them.</div>

## The fix that survives a rebuild

I don't want a cleverer threshold; I want a detection that doesn't depend on speed. Three changes, all written where a rebuild of the lab won't erase them (`local_rules.xml` and the manager's shared `agent.conf`, never on the agent itself):

1. **A long-window rule.** A custom rule that counts failures from one source IP over 30 minutes, not two. It won't catch the single typo, but it will catch 40 failures from one address no matter how they're spaced.
2. **Alert on success after failure.** The event that should never be quiet is a *successful* login from an IP that has been failing. That is the moment a brute force became a breach, and it's independent of rate.
3. **Watch the edge too.** Ship pfSense logs to the same manager. A spread-out attack that hides in host noise is still a single source hammering one port at the border.

Then an active response to drop the source IP at the firewall once the long-window rule trips — so the slow attacker gets the same treatment as the fast one.

## What I'd change before trusting it in production

- **Test the throttled case on purpose.** A detection you've only seen catch the loud attack is a detection you haven't tested. Slow it down until it goes quiet, then fix that.
- **Rank success-after-failure above volume.** One login matters more than a thousand misses.
- **Tune to real traffic.** On a live box the level-5 failures are constant; the goal isn't zero noise, it's that the *shape* that means "breach" always escalates.

A patient attacker is betting your detection only knows how to count fast. Prove them wrong, in a lab, before it's not a lab.

What's the slowest brute force your current detection would still catch — and have you actually tried it?
