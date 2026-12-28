# Authoritative SOC 2 documentation

Use these primary AICPA & CIMA sources when designing, explaining or reviewing
RepoTown's [SOC 2 goal](city.md#soc-2-goal). Cite the document and criterion,
not a summary or vendor checklist. The checker is a detective control for a
simulation. It is not an examination, certification or opinion. In a source
checkout, `spec/Soc2.md` explains how the local controls map to these sources.

Verified 2026-12-28. The AICPA download pages may require a free account.
Where AICPA publishes a public PDF, the PDF link goes directly to that file.
`#page=` anchors are PDF page numbers, not printed page numbers.

## Criteria and standards

| Document | Status and use |
| --- | --- |
| [SOC suite of services](https://www.aicpa-cima.com/resources/landing/system-and-organization-controls-soc-suite-of-services) | AICPA landing page for SOC 1, SOC 2, SOC 3 and related services. Start here for current SOC 2 resources. |
| [2017 Trust Services Criteria (With Revised Points of Focus – 2022)](https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022) ([PDF][tsc]) | TSP section 100. The **criteria** for security, availability, processing integrity, confidentiality and privacy. The 2022 revisions changed points of focus, not the criteria. Points of focus are not a required checklist. |
| [2018 SOC 2 Description Criteria (With Revised Implementation Guidance – 2022)](https://www.aicpa-cima.com/resources/download/get-description-criteria-for-your-organizations-soc-2-r-report) ([PDF][dc]) | DC section 200. Criteria for management's system description, DC1–DC9: services, commitments, components, incidents, complementary user and subservice organization controls and significant changes. |
| [SOC 2 examination guide](https://www.aicpa-cima.com/cpe-learning/publication/soc-2-reporting-on-an-examination-of-controls-at-a-service-organization-relevant-to-security-availability-processing-integrity-confidentiality-or-privacy) | The AICPA's authoritative guide to applying the attestation standards to SOC 2 and SOC 3 examinations, including type 1 and type 2 reports. Paid publication. |
| [AICPA SSAEs – currently effective](https://www.aicpa-cima.com/resources/download/aicpa-ssaes-currently-effective) ([AT-C PDF][atc]) | The attestation standards that govern the examination. Use [AT-C 105][atc105] for concepts common to all attestation engagements and [AT-C 205][atc205] for assertion-based examinations. |
| [Proposed 2027 TSC and description criteria](https://www.aicpa-cima.com/resources/download/aicpa-exposure-drafts-proposed-2027-soc-2-trust-services-criteria-and-description-criteria) | Exposure drafts from the Assurance Services Executive Committee (ASEC), posted 2026-11-16. These are **proposals, not effective criteria**. Do not cite them as current requirements. |

### Criteria locations in the 2017 TSC PDF

| Series | Topic | PDF page |
| --- | --- | --- |
| CC1 | Control environment | [14][cc1] |
| CC2 | Information and communication (CC2.1 quality information) | [19][cc2.1] |
| CC3 | Risk assessment | [24][cc3] |
| CC4 | Monitoring activities | [30][cc4] |
| CC5 | Control activities (CC5.1 selects and develops controls) | [31][cc5.1] |
| CC6 | Logical and physical access (CC6.3 authorizes, modifies or removes access) | [34][cc6], CC6.3 [36][cc6.3] |
| CC7 | System operations | [40][cc7] |
| CC8 | Change management (CC8.1) | [45][cc8.1] |
| CC9 | Risk mitigation (CC9.2 vendor and business partner risk) | [47][cc9], CC9.2 [48][cc9.2] |
| A1 | Availability | [50][a1] |
| C1 | Confidentiality | [52][c1] |
| PI1 | Processing integrity | [53][pi1] |
| P1–P8 | Privacy | [57][p] |

The RepoTown checker cites only CC2.1, CC5.1, CC6.3, CC8.1 and CC9.2. In the DC 200
PDF, DC1 starts on [page 10][dc1] and DC9 on [page 29][dc9].

## Nonauthoritative AICPA guidance

The AICPA labels these as practice aids, FAQs or technical Q&As. Use them to
interpret the criteria, not as a substitute for them.

- [FAQs for SOC 2 and SOC 3 examinations](https://www.aicpa-cima.com/resources/article/read-the-latest-faqs-for-soc-2-r-and-soc-3-r-examinations)
- [Effect of the use of software tools on SOC 2 examinations](https://www.aicpa-cima.com/resources/article/faqs-effect-of-the-use-of-software-tools-on-soc-2-r-examinations).
  Relevant to automated evidence collection and tools such as this checker.
- [TQA section 9561: effect of a service organization's use of AI on SOC 1 and SOC 2 examinations](https://www.aicpa-cima.com/resources/download/tqa-section-9561-soc-examinations-effect-of-the-service-organizations-use-of-ai-on-soc1-and-soc2-examinations)
- [Information for service organization management in a SOC 2 engagement](https://www.aicpa-cima.com/resources/download/see-what-service-organization-management-needs-to-know-about-soc-2-r)
- [Illustrative SOC 2 report with illustrative system description](https://www.aicpa-cima.com/resources/download/illustrative-soc-2-r-report-with-description-and-assertion)
- [Mappings of the TSC to other frameworks](https://www.aicpa-cima.com/resources/article/get-mappings-relevant-to-the-soc-suite-of-services)
- [Common peer review deficiencies in SOC 1 and SOC 2 engagements](https://www.aicpa-cima.com/resources/download/see-common-peer-review-deficiencies-from-soc-1-r-and-soc-2-r-engagements)
- [SOC communications guidelines](https://www.aicpa-cima.com/resources/article/aicpa-system-and-organization-controls-communications-guidelines).
  Covers how to refer to SOC reports and the SOC logo. RepoTown must not imply
  that a town is SOC 2 compliant or certified.

## Provider evidence

- [GitHub Enterprise Cloud SOC 2 Type 2 report listings](https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb902)
  and [enterprise access instructions](https://docs.github.com/en/enterprise-cloud@latest/admin/overview/accessing-compliance-reports-for-your-enterprise).
  The public catalogue reviewed on 2026-12-28 lists six-month periods ending
  March 2025, September 2025 and March 2026. The reports require access;
  the listings do not disclose tests, exceptions or customer requirements.
- [SOC 2 bridge letters](https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb910)
  do not extend the auditor's opinion. The separate [SOC 3 reports](https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb91a)
  do not substitute for SOC 2 review or evidence of customer operation.

## Third-party reading

- [Strac, GitHub SOC 2 Compliance: What to Configure & How to Prove It](https://www.strac.io/blog/github-soc-2-compliance).
  A vendor's GitHub checklist, not AICPA requirements or RepoTown policy.
- [TristanToye/SOC2-guide](https://github.com/TristanToye/SOC2-guide/blob/c84603e9c069a95646fb8199d6ab453f73e7b027/README.md).
  A 2022 founder checklist, not a source of required tools or observation periods.

[tsc]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf
[cc1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=14
[cc2.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=19
[cc3]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=24
[cc4]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=30
[cc5.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=31
[cc6]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=34
[cc6.3]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=36
[cc7]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=40
[cc8.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=45
[cc9]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=47
[cc9.2]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=48
[a1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=50
[c1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=52
[pi1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=53
[p]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=57
[dc]: https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf
[dc1]: https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf#page=10
[dc9]: https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf#page=29
[atc]: https://assets.ctfassets.net/rb9cdnjh59cm/5iAvJCRsZitbYGkL87ptLh/28734e53f84bfedcf278b5f70ba285a0/ps-at-c-sections.pdf
[atc105]: https://assets.ctfassets.net/rb9cdnjh59cm/5iAvJCRsZitbYGkL87ptLh/28734e53f84bfedcf278b5f70ba285a0/ps-at-c-sections.pdf#page=32
[atc205]: https://assets.ctfassets.net/rb9cdnjh59cm/5iAvJCRsZitbYGkL87ptLh/28734e53f84bfedcf278b5f70ba285a0/ps-at-c-sections.pdf#page=138
