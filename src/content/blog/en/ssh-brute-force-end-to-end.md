---
title: "SSH brute force, end to end: what fired and what stayed quiet"
description: "I point a brute-force tool at the lab's edge and follow it into the SIEM — the rule that fired, the one that didn't, and the slow attack that walks past both."
lang: "en"
pubDate: 2026-12-21
draft: false
translationKey: "ssh-brute-force-end-to-end"
series: "Field Notes"
part: 2
tags: ["wazuh", "ssh", "detection", "siem", "brute force"]
---

Before the technical part, let me say what all this is for.

I've spent years inside real networks — infrastructure, hardening, response — and my background is cyber warfare: thinking like the attacker. This blog is where I put that to work on the other side, in the open. The point isn't to show off tools. It's to document, step by step, how a small team catches what matters — without a twenty-person SOC or an expensive SIEM behind it.

Every entry is a full experiment: I run the attack in an isolated lab, watch what the SIEM sees, and write down what worked, what didn't, and what I'd change before trusting it in production. Nothing comes from a live environment; it's all rebuilt with a fictitious company and synthetic data.

How far do I want to take this? To a repeatable playbook — so anyone with two or three people and open tools (Wazuh, pfSense, the stack I use here) can take these notes and stand up detection that holds against a real attacker, not just a bot. I'm starting with the most common thing there is — an SSH brute force — because if your detection doesn't catch that cleanly, the rest is decoration.

With that said, into the lab.

The target is a stand-in for the kind of shop I work with — call it **Meridian**, a three-person logistics operator with one Linux server reachable over SSH because someone, years ago, needed remote access and never took it away. It all runs on fresh `10.20.0.0/24` lab ranges.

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

Wazuh's sshd decoder tags each line, and the stock ruleset escalates in three steps:

- Each individual failure matches a **low-level rule** — `5760`, "sshd: authentication failed", level 5. On its own it raises **no alert**; if it did, every typo on every server would page you.
- Once the failures pile up from one source, the aggregate rule **`5763` — "sshd: brute force trying to get access to the system"** fires at level 10.
- And because my wordlist held the right password, the login eventually went through. That tripped **`40112` — "Multiple authentication failures followed by a success"** at level 12. This is the one that matters: the moment the brute force stopped being noise and became a breach.

Those escalated events are what actually reach the dashboard:

```json
{
  "rule": { "id": "40112", "level": 12,
            "description": "Multiple authentication failures followed by a success." },
  "data": { "srcuser": "deploy" },
  "agent": { "name": "srv01" }
}
```

<figure>
  <img src="/blog/ssh-brute-force/wazuh-alert.jpg" alt="Wazuh events for srv01: repeated 5760 authentication failures, rule 5763 brute force at level 10, and rule 40112 — multiple authentication failures followed by a success — at level 12" />
  <figcaption>The real run on srv01: failures (5760) pile into a brute-force alert (5763), then the successful login trips 40112 at level 12.</figcaption>
</figure>

Loud attack, clean detection. If I stopped here it would look like the SIEM has SSH covered. It doesn't.

## What stayed quiet

I ran the loud version. The slow one I didn't run — I didn't need to, because the gap here is arithmetic, not luck.

Change one flag and the same attack throttles right down:

```bash
hydra -l deploy -P rockyou-top1000.txt ssh://10.20.0.20 -t 1 -W 45
```

One thread, a 45-second wait between attempts. Every failure still lands in the log, and every one still matches rule `5760`. But `5763` and `40112` are frequency rules: they fire on failures — and the success that follows — piled up **inside a window**. At one attempt every 45 seconds, that window never fills. The failures arrive, get logged at level 5, and never escalate. A thousand guesses, no alert, for as long as the attacker is patient.

This is the part my offensive background makes obvious — the first thing you do against a frequency rule is get under its frequency. The threshold that stops the bot is a published number, and a patient attacker just stays below it.

<figure>
  <img src="/blog/ssh-brute-force/window.svg" alt="Two timelines: a fast attack fills the window and triggers rule 5763; a slow attack stays under the threshold and raises no alert" />
  <figcaption>Same thousand guesses. The frequency window only ever sees "too many, too fast."</figcaption>
</figure>

<div class="callout">A frequency rule answers "too many, too fast?" It cannot answer "too many, ever?" Those are different questions, and the slow attack lives in the gap between them.</div>

## The fix that survives a rebuild

I don't want a cleverer threshold; I want a detection that doesn't depend on speed. Three changes, all written where a rebuild of the lab won't erase them (`local_rules.xml` and the manager's shared `agent.conf`, never on the agent itself):

1. **A long-window rule.** A custom rule that counts failures from one source IP over 30 minutes, not two. It won't catch the single typo, but it will catch 40 failures from one address no matter how they're spaced.
2. **Lean on the success-after-failure rule.** Wazuh already ships exactly this — `40112`, "multiple authentication failures followed by a success", level 12. It's the highest-value SSH alert you have, so wire it to your notifications and widen its correlation window, because a slow attacker's failures and eventual success can land outside the default span.
3. **Watch the edge too.** Ship pfSense logs to the same manager. A spread-out attack that hides in host noise is still a single source hammering one port at the border.

Then an active response to drop the source IP at the firewall once the long-window rule trips — so the slow attacker gets the same treatment as the fast one.

## What I'd change before trusting it in production

- **Test the throttled case on purpose.** A detection you've only seen catch the loud attack is a detection you haven't tested. Slow it down until it goes quiet, then fix that.
- **Rank success-after-failure above volume.** One login matters more than a thousand misses.
- **Tune to real traffic.** On a live box the level-5 failures are constant; the goal isn't zero noise, it's that the *shape* that means "breach" always escalates.

A patient attacker is betting your detection only knows how to count fast. Prove them wrong, in a lab, before it's not a lab.

What's the slowest brute force your current detection would still catch — and have you actually tried it?
