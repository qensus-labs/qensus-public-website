---
title: Elastic{ON} Amsterdam 2026 Highlights
kind: Conference Blog
date: 2026-10-21
author: Arnold van Wijnbergen
image: elasticon-forge-the-future.webp
address: elastic/conference-blog-elasticon-amsterdam-2026-highlights
categories: conferences, elastic, observability, partner, security
---

## Introduction

What a day! 🙏

Yesterday I had the pleasure of attending Elastic{ON} Amsterdam 2026 at the Beurs van Berlage. And what a great event it was! The venue was packed with people passionate about Search, Observability, Security and AI. Always great to see so many people come together to share ideas, discuss challenges and learn from each other.

As someone working at the intersection of Security and Observability, I was particularly interested in how Elastic is evolving its platform and how organizations are putting these technologies into practice. Looking at the agenda, there were some really interesting sessions covering intelligent security investigations, scaling Elasticsearch on Kubernetes and the evolution towards AI-powered observability.

Let’s take a look at some of the highlights that caught my attention!

## Meet AlertZero: Way forward toward Inbox zero for your alert queue

Let’s start with Security. Jackie McGuire, **Senior Director of Security PMM at Elastic**, discussed a challenge familiar to many SOC teams: analysts are often overwhelmed by repetitive alert queues, while attackers continue to move faster.

The AlertZero initiative aims to clear the alert backlog through automation and intelligent investigation. With expanded Attack Discovery capabilities and the new Alert Analysis Workflows, Elastic is taking steps towards automating the process from alert classification to case creation.

Interesting here is the role of agentic workflows to enrich alert data and support the investigation process. At the same time, analysts remain involved in the decision-making process. Automation should help security teams focus on the alerts that really matter, rather than simply producing more alerts to investigate.

Also, making investigation findings available in natural language is a nice addition. After all, the outcome of a security investigation needs to be understandable to the people who have to take action.

We believe this is an important development for SOC teams. Reducing repetitive work and improving the quality of investigations can help analysts spend more time on actual threats. Definitely an interesting direction for improving security operations!

Read the Elastic announcement [here.](https://ir.elastic.co/News--Events/news/news-details/2026/Elastic-Announces-AlertZero-a-Team-of-Specialized-AI-Agents-for-the-Security-Operations-Lifecycle/default.aspx)

## Customer story how CJIB scaled Elasticsearch on Kubernetes without losing sleep, from logs towards XDR

Next, a recognizable journey for anyone who has worked with centralized logging and observability platforms. **Ricardo Guijt** together with **Sudhindra Sukumara,**  shared how their original centralized log store evolved into a full-fledged Security Information and Event Management (SIEM) and XDR platform.

What started as a solution for collecting and searching logs grew into a platform powered by Elasticsearch and Kubernetes. The move towards Elastic Cloud on Kubernetes (ECK) played an important role in this evolution, together with scaling the platform and developing custom detection rules.

Of course, running such a platform also comes with technical challenges. Scaling Elasticsearch on Kubernetes requires careful consideration of architecture, resources and operations. It was great to see a customer story that focuses not only on the technology itself, but also on the lessons learned along the way.

Another interesting aspect was the first exploration of Large Language Models (LLMs) and the use of Elastic workflows. As AI and Automated Response (SOAR) become increasingly relevant to security operations, it is good to see organizations investigating how these capabilities can complement existing platforms.

A great example of how a logging solution can evolve into something much more valuable. And a reminder that building a successful SIEM/XDR is not just about collecting data; it’s also about making that data useful for detection and investigation.

## Customer story on Intelligent observability: Norion Bank’s evolution with Elastic and Azure

Another interesting customer story came from Norion Bank. **Per Lindblad, Observability Platform Engineer at Norion Bank**, and **Mike Richter, Principal Partner Solution Architect at Microsoft**, presented how the bank has evolved its use of Elastic since 2018.

Initially, Elastic was used as a basic log storage and search solution. Over time, the platform moved from on-premises hosting to the cloud, eventually consolidating on Azure, where the bank’s workloads now reside.

During the past two years, Norion Bank has expanded its use of Elastic into a full observability platform. This includes Application Performance Monitoring (APM) with OpenTelemetry, dashboards and alerts.

What makes this evolution particularly interesting is the next step: developers are now embracing AI assistants, agent builders and Model Context Protocol (MCP) tooling.

This shows how observability is evolving beyond simply monitoring infrastructure and applications. Having the right telemetry and context can also help developers understand their systems, investigate problems and improve their daily workflows.

A nice example of how a platform that started with log storage can grow alongside an organization’s needs. And with AI becoming part of the developer experience, the importance of reliable observability and accessible operational data will only increase.

## Closing Thoughts

Another great Elastic{ON} edition! From intelligent acceleration towards optimized technology, the sessions showed how organizations are getting more value out of their data.

What stood out to us is that these developments are not just about introducing new technology. They are about solving real challenges: reducing the workload on security analysts, building scalable platforms and helping developers work more efficiently.

AI is becoming an increasingly important part of this evolution, but the foundations remain essential. Good data, reliable platforms, meaningful context and effective monitoring are still key to making these solutions work in practice.

And, of course, it was great to see the Elastic community come together in Amsterdam. Inspirational talks, practical customer stories and plenty of opportunities to exchange ideas.

Thank you, Elastic, for organizing such a great event! Looking forward to seeing what comes next. 🚀
