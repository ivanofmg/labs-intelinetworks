---
title: "Why the lab, not the network"
description: "Everything I publish here is rebuilt from scratch in an isolated lab. My day job is offensive-leaning security — which is exactly why nothing from a live network ends up on this blog."
lang: "en"
pubDate: 2026-12-20
draft: false
translationKey: "why-the-lab-not-the-network"
series: "Field Notes"
part: 1
tags: ["purple team", "detection", "homelab", "ethics"]
---

Most security write-ups you read were built inside the author's real network. Mine aren't, and that's a deliberate choice worth explaining before the first technical post lands.

My background is offensive-leaning: a graduate specialization in cyber warfare, and day work that runs from network and infrastructure hardening to incident readiness and red-team-style testing. That is precisely why this blog is built the other way around. The more you understand how an intrusion actually works, the more obvious it becomes that a public post mapping a production network is a gift to the next person probing it.

So I gave this blog one rule, and it is not negotiable.

## Nothing from a live environment, ever

No client network. No employer network. No real IP ranges, hostnames, account names, or screenshots with anything live in the frame. Two reasons, and they reinforce each other:

- **It isn't mine to publish.** The architecture of a network I was trusted with belongs to the organization that owns it, NDA or not.
- **Offense-informed defense cuts both ways.** If I think like an attacker to defend a system, I also have to think about the attacker reading this. A write-up that leaks a real topology, a detection gap, or a tool path is reconnaissance I handed over for free.

Everything here is instead rebuilt in an isolated lab: fresh address ranges, a fictitious company, synthetic data and users, and screenshots scrubbed before they go anywhere. The working test is simple — **if you can't reproduce it from zero, it doesn't get published.** That constraint makes the writing better, not worse. It forces each post down to the mechanism, which is the part that actually transfers to your environment.

## What this blog is

Detection engineering, seen from the attacker's side. The format repeats:

1. **Run the attack in the lab.** A real technique against a target I own.
2. **Watch what it leaves behind.** Which log recorded it, and where.
3. **Build the detection.** The rule that fires, honestly including the one that didn't, and why.
4. **Make it survive a rebuild.** Configuration a small team can actually keep running.

The stack is deliberately small-team: Proxmox for virtualization, pfSense at the edge, Wazuh as the SIEM, Sysmon and Active Directory on the Windows side, Suricata and Zeek for the wire, and n8n for the response steps. No enterprise SIEM, no team of twenty. If it only works with a budget most of us don't have, it isn't the lesson I'm after.

## Who it's for

The two- or three-person team that owns security without a SOC behind it — the operator in the US or Latin America who has to decide what to patch first on a Friday afternoon and has no one to hand the pager to. I work on both sides of that border and in both languages, so every note here is published in English and Spanish.

<div class="callout">A note on the offensive side: I'm not hiding it, and I'm not publishing it. The attacks live in the lab so the defenses can be written in the open. That's the trade, and it's the whole point of "purple."</div>

First technical note is next: a brute-force attempt against the lab's edge, followed end to end into the SIEM — what fired, what stayed quiet, and what I'd change before trusting it in production.
