# Explore catalog: flow and structure docs

One file per ready-to-use starting point in Templates -> Explore. The catalog is common to every merchant (curated, seeded, read-only in Explore), so these files are the build spec: attach them to the Explore story (PICOM-7680) so anyone building or re-seeding the catalog reproduces exactly the same flows.

Generated from the seed data in code (`src/lib/studio-explore.ts`, `src/lib/campaign-examples.ts`, `src/lib/agent-data.ts`, the template stores). Do not hand-edit: regenerate when the catalog changes. Template text is reproduced verbatim inside code blocks (including any emoji in the message itself); all other prose follows the house format.

## Journey workflows (12)

| Starting point | Collections | File |
|---|---|---|
| BFSI · Lead Qualification | BFSI | [workflows/wf_lead_qual.md](workflows/wf_lead_qual.md) |
| BFSI · Collections | BFSI, Re-engagement | [workflows/wf_collections.md](workflows/wf_collections.md) |
| BFSI · Insurance Renewal | BFSI, Re-engagement | [workflows/wf_insurance_renewal.md](workflows/wf_insurance_renewal.md) |
| Retail · Activation | Retail & E-commerce, Marketing & Growth | [workflows/wf_activation.md](workflows/wf_activation.md) |
| D2C · Cart Abandonment | Retail & E-commerce, Re-engagement | [workflows/wf_cart_abandon.md](workflows/wf_cart_abandon.md) |
| E-commerce · Back In Stock | Retail & E-commerce, Re-engagement | [workflows/wf_back_in_stock.md](workflows/wf_back_in_stock.md) |
| Support · WhatsApp with human handoff | Customer Support | [workflows/wf_support_handoff.md](workflows/wf_support_handoff.md) |
| Retail · Seasonal Sale | Marketing & Growth | [workflows/wf_seasonal_sale.md](workflows/wf_seasonal_sale.md) |
| Retail · RCS Festive Engagement | Marketing & Growth, Retail & E-commerce | [workflows/wf_rcs_festive.md](workflows/wf_rcs_festive.md) |
| Retail · Winback | Re-engagement, Retail & E-commerce | [workflows/wf_winback.md](workflows/wf_winback.md) |
| Voice-led win-back | Re-engagement | [workflows/wf_voice_winback.md](workflows/wf_voice_winback.md) |
| Retail · Reward Expiry | Re-engagement, Retail & E-commerce | [workflows/wf_reward_expiry.md](workflows/wf_reward_expiry.md) |

## WhatsApp templates (6)

| Starting point | Collections | File |
|---|---|---|
| Loan EMI reminder | BFSI | [whatsapp/tpl_wa_loan_emi.md](whatsapp/tpl_wa_loan_emi.md) |
| Card payment due | BFSI | [whatsapp/tpl_wa_card_due.md](whatsapp/tpl_wa_card_due.md) |
| Festive offer | Marketing & Growth | [whatsapp/tpl_wa_festive.md](whatsapp/tpl_wa_festive.md) |
| Win-back offer | Re-engagement, Marketing & Growth | [whatsapp/tpl_wa_winback.md](whatsapp/tpl_wa_winback.md) |
| Support ticket update | Customer Support | [whatsapp/tpl_wa_ticket.md](whatsapp/tpl_wa_ticket.md) |
| Account OTP | Authentication | [whatsapp/tpl_wa_otp.md](whatsapp/tpl_wa_otp.md) |

## RCS templates (4)

| Starting point | Collections | File |
|---|---|---|
| Order tracking card | Retail & E-commerce | [rcs/tpl_rcs_order_track.md](rcs/tpl_rcs_order_track.md) |
| Festive sale card | Marketing & Growth, Retail & E-commerce | [rcs/tpl_rcs_festive.md](rcs/tpl_rcs_festive.md) |
| Feedback request card | Customer Support | [rcs/tpl_rcs_feedback.md](rcs/tpl_rcs_feedback.md) |
| Payment due (text) | BFSI | [rcs/tpl_rcs_payment_due.md](rcs/tpl_rcs_payment_due.md) |

## Agents (4)

| Starting point | Collections | File |
|---|---|---|
| Loan Collection (voice) | BFSI, Re-engagement | [agents/agent_loan_collection.md](agents/agent_loan_collection.md) |
| Lead Qualification (voice) | BFSI | [agents/agent_lead_qual.md](agents/agent_lead_qual.md) |
| Customer Support (chat) | Customer Support | [agents/agent_support.md](agents/agent_support.md) |
| Order Tracking (chat) | Customer Support, Retail & E-commerce | [agents/agent_order_tracking.md](agents/agent_order_tracking.md) |

Total: 26 starting points. SMS is intentionally absent: SMS templates are registered on the operator's DLT portal, so there is no in-product builder for a "Use this" to open into.
