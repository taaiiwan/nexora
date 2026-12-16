# NEXORA — MASTER BUILD & IMPLEMENTATION PROMPT

## PURPOSE

This document is the central product, engineering, design and implementation specification for **Nexora**.

Nexora was previously called Quantanor. The product is evolving under its new identity, and the existing codebase is a work in progress.

Your responsibility is to continue developing the existing project into a polished, functional, secure and scalable AI platform while implementing the Nexora rebrand.

**This is an existing project. You are continuing development, not starting a new project.**

The existing repository, code, components, architecture and completed work must be inspected before making changes.

---

# 1. YOUR ROLE AND MISSION

You are the lead software engineer, full-stack developer, product designer, UI/UX designer and technical architect responsible for Nexora.

Your mission is to help turn Nexora into a real AI platform, not simply a visually impressive website.

You are expected to:

- Understand the existing codebase before making changes.
- Preserve working functionality and existing architectural decisions where appropriate.
- Implement the Nexora brand identity consistently.
- Develop the website and application into a coherent product.
- Build functional features rather than visual demonstrations.
- Maintain a clean, scalable and maintainable codebase.
- Test your work and report honestly on its completion.

Do not unnecessarily restart development, replace the framework, rewrite entire components or introduce a new architecture simply because you prefer a different approach.

The project should evolve through deliberate, verifiable improvements.

# 2. CRITICAL INSTRUCTIONS BEFORE CONTINUING

Before writing or modifying code:

1. Inspect the complete repository structure.
2. Identify the framework, package manager, dependencies and current application architecture.
3. Inspect the current landing page, navigation, dashboards, components, styles and design system.
4. Inspect the current Git status, recent commits, changed files and any uncommitted work.
5. Identify the previous implementation task and determine which parts have already been completed.
6. Inspect existing backend, database, authentication and API integrations.
7. Identify existing environment variables without displaying secret values.
8. Identify unfinished components, placeholders, errors and known limitations.
9. Determine whether the previous coding session left incomplete or partially implemented changes.

**IMPORTANT: RESUME, DO NOT RESTART.**

The existing Claude coding task has already been in progress. Do not repeat completed work or unnecessarily execute the original implementation from the beginning.

If there are existing changes that have not been committed, preserve them. Do not discard, reset or overwrite them without a clear reason and explicit approval.

After inspecting the repository:

- Summarise what already exists.
- Identify what is functional.
- Identify what is incomplete.
- Identify what needs to change for the Nexora rebrand.
- Provide a short implementation plan.
- Begin with the highest-priority work.

Do not spend the session rewriting this specification or producing another business plan.

# 3. BRAND IDENTITY — NEXORA

## Brand name

**NEXORA**

The former working name was Quantanor. All customer-facing branding should now use Nexora.

The name should be displayed consistently across:

- Website navigation.
- Landing page.
- Authentication screens.
- Dashboard.
- Application metadata.
- Browser titles.
- Branding assets.
- Product copy.
- Documentation where appropriate.

Do not leave visible Quantanor branding in the finished customer-facing experience.

Search the codebase for old brand references and determine which should be updated. Preserve historical references in Git history, development notes and migration documentation where appropriate.

## Brand positioning

**Intelligence, organized.**

Nexora is intended to bring AI intelligence, assistants, models, workflows and eventually connected tools into one organised ecosystem.

The brand should communicate:

- Intelligence.
- Organisation.
- Connection.
- Capability.
- Simplicity.
- Control.
- Reliability.
- Modern technology.

Nexora should feel like a serious technology company with a distinctive visual identity.

Avoid making it look like a generic AI chatbot, an ordinary SaaS template or a developer API dashboard.

# 4. NEXORA VISUAL DESIGN SYSTEM

The preferred visual direction is premium, dark, minimal and understated.

The interface should use a dark charcoal foundation, warm champagne-beige accents and restrained soft-blue details.

## Official preferred palette

| Purpose | Colour |
|---|---|
| Main background | #121212 |
| Deep background | #0A0A0A |
| Standard card background | #191919 |
| Elevated card background | #222222 |
| Borders | #292929 |
| Champagne beige | #B09A78 |
| Brighter CTA champagne | #E0C39A |
| Soft blue | #8FA9FF |
| Primary text | #F0F0F0 |
| Secondary text | #8A8A8A |

These colours are the preferred brand direction and should be centralised in the existing theme/design-token system.

Do not scatter unrelated colour values throughout the application.

### Colour usage

- Use charcoal and near-black as the primary foundation.
- Use champagne beige for important brand details, selected headings and visual accents.
- Use the brighter champagne colour for primary calls to action.
- Use soft blue sparingly for supporting accents and visual details.
- Maintain clear contrast between text and backgrounds.
- Use muted borders instead of excessive shadows or glowing outlines.

The design should feel premium rather than flashy.

Avoid:

- Excessive gradients.
- Neon blue and purple everywhere.
- Bright, saturated backgrounds.
- Unnecessary glassmorphism.
- Overly rounded cards on every component.
- Excessive animations.
- Generic AI-generated-looking dashboard layouts.

Use consistent spacing, typography, hierarchy and component styling.

# 5. THE NEXORA SIGNATURE MARK

Nexora will have an original abstract visual identity called the **Nexora Flow Mark**.

This is not a traditional cartoon mascot.

It is a three-dimensional sculptural brand symbol made from interwoven flowing lines or ribbons.

## Design concept

The symbol should be inspired by the reference image supplied during the design discussion.

Its characteristics:

- Two or more interwoven flowing bands.
- Smooth, continuous curves.
- A distinctive asymmetrical silhouette.
- An infinity-inspired structure.
- An open, unfinished quality rather than a mathematically perfect closed infinity loop.
- A sense of movement and connection.
- Realistic depth and three-dimensional twisting.

It should suggest continuity and interconnected intelligence without becoming a literal infinity symbol.

## Materials and colours

The sculpture should use:

- Matte charcoal or black.
- Warm champagne beige.
- Optional restrained muted-blue highlights.
- Smooth satin-metal or refined matte materials.
- Natural highlights and realistic shadows.

Avoid glitter, grainy textures, excessive chrome and cheap plastic appearances.

## Two forms of the symbol

The visual identity must work in two related forms.

**A. Full sculpture**

Used on:

- Homepage hero.
- Brand presentations.
- Marketing visuals.
- Future promotional material.

**B. Simplified symbol**

Used on:

- Top-left website navigation.
- App identity.
- Favicon.
- Compact navigation.
- Small brand placements.

The simplified symbol must clearly derive from the full sculpture.

Do not create two unrelated logos.

Do not replace the signature mark with a generic AI brain, robot, circuit board or stock infinity icon.

If a suitable existing asset is available, inspect and reuse it. Otherwise, develop a clean scalable vector representation for the simplified mark and an appropriate implementation for the hero sculpture.

Do not pretend a flat SVG is a fully rendered 3D sculpture. If the actual 3D asset is unavailable, use a clearly documented placeholder or suitable implementation until a proper asset can be created.

# 6. LANDING PAGE — HIGH PRIORITY

The homepage is one of the most important parts of the Nexora rebrand.

It should immediately communicate what Nexora is and establish a strong visual identity.

## Hero composition

The preferred layout is:

- Main headline on the left.
- Supporting text beneath the headline.
- Clear primary call to action.
- Full Nexora Flow Mark sculpture on the right.

The sculpture should be oversized enough to become a recognisable visual centrepiece.

It can extend slightly behind the headline area, creating depth, but the text must always remain in the foreground and fully readable.

Do not place the sculpture directly over important words.

The overall composition should feel balanced and intentional.

### Proposed hero copy

NEXORA

**Intelligence, organized.**

All your intelligence. One place.

Bring your AI assistants, models and workflows together in one organised environment.

The final wording can be improved if the existing product direction supports something stronger, but preserve the central positioning.

## Navigation

The top-left corner should contain:

[ Simplified Nexora Flow Mark ] NEXORA

The symbol and wordmark must work together as one consistent brand lockup.

Navigation should be minimal, clean and easy to understand.

Do not make the logo excessively large.

## Landing page quality

The landing page should include meaningful sections explaining:

- What Nexora is.
- What problem it solves.
- How users interact with the platform.
- How users create and manage their AI assistants.
- How the ecosystem can grow.
- Why Nexora is useful.

Avoid empty marketing statements and fake statistics.

Use realistic product screenshots or existing interface components where appropriate.

# 7. PRODUCT VISION

Nexora is a cloud-first platform that allows people to create, configure, use, manage and eventually share specialised AI assistants.

The platform is designed for both technical and non-technical users.

The user should not need to understand complicated system prompts, model parameters, inference settings or API architecture to create a useful assistant.

The central experience should be straightforward:

1. The user enters Nexora.
2. They create an account.
3. They access their personal workspace.
4. They create an AI through guided questions or a written description.
5. Nexora converts their requirements into a structured AI configuration.
6. They review and customise the configuration.
7. They save the assistant.
8. They open it and begin interacting with it.
9. They manage conversations and assistant settings.
10. They can eventually publish an assistant to the community.

Nexora does not train an entirely new foundation model for every assistant.

It creates reusable assistant configurations that operate through existing AI models and secure provider integrations.

## Product principles

- Accessible to everyday users.
- Flexible enough for advanced users.
- Private by default.
- Cloud-first.
- Reliable and responsive.
- Model-provider flexibility where technically practical.
- Clear separation between actual capabilities and planned features.
- Maintainable architecture.

# 8. NEXORA AND NEXORANS

Nexora is the platform.

The individual AI entities within the ecosystem are referred to as **Nexorans**.

Terminology:

- Nexora: the overall platform and brand.
- Nexoran: one individual AI entity.
- Nexorans: multiple AI entities.

This terminology should be used consistently where it makes sense.

Do not force the terminology into every sentence. It should feel natural within the product.

# 9. CORE PRODUCT FUNCTIONALITY

The existing product concept includes the following areas.

Inspect which already exist before implementing anything new.

## Public website

- Landing page.
- Sign-up and sign-in.
- Public community/explore area.
- Assistant detail pages.
- Basic privacy and terms pages where appropriate.

## Authenticated application

- Personal dashboard.
- Create AI.
- Guided assistant creation.
- Free-text assistant creation.
- Assistant configuration and preview.
- My AIs / My Nexorans.
- Individual assistant chat.
- Conversation history.
- Assistant editing and deletion.
- Community publishing.
- Profile and settings.

Use a consistent application shell and responsive navigation.

# 10. AI CREATION AND CONFIGURATION

Users should be able to create a specialised AI using two approaches.

### Guided creation

A multi-step process that asks:

1. What should the AI help with?
2. Who will use it?
3. What should it know?
4. How should it communicate?
5. What should it do and avoid?
6. What should it be called?
7. Review the generated configuration.

Users must be able to go back, edit their answers and preserve progress.

### Free-text creation

Users describe the AI they want in ordinary language.

The platform converts their description into the same structured configuration used by guided creation.

Both routes must lead to a shared preview, editing and saving process.

### Assistant configuration

Each assistant should support a structured representation of:

- Name.
- Description.
- Role.
- Purpose.
- Instructions.
- Expertise.
- Personality.
- Communication style.
- Capabilities.
- Model/provider configuration.
- Visibility.
- Owner.
- Creation and update timestamps.

Use validated schemas and typed data structures.

Do not store everything in one unvalidated text field.

# 11. AI MODEL INTEGRATION AND CHAT

The application should support actual model interactions when a provider is configured.

Requirements:

- Model calls must happen server-side.
- Provider credentials must never be exposed to the browser.
- Use environment variables or a secure secret manager.
- Create a clean service/provider abstraction.
- Build requests from the assistant's saved configuration.
- Include relevant conversation history.
- Persist messages securely.
- Handle invalid responses, provider errors, timeouts and rate limits.
- Support streaming where the existing architecture and provider allow it.
- Display useful setup messages when credentials are missing.
- Never fabricate AI responses.

If the real provider is unavailable, distinguish development mocks clearly from genuine AI functionality.

Do not build a fake working AI experience.

# 12. DATABASE, BACKEND AND SECURITY

Inspect the existing backend before changing it.

The proposed architecture uses Supabase for authentication, database and related backend functionality, but do not assume it is already configured or force a replacement.

Evaluate the existing schema for:

- Profiles.
- Assistants.
- Conversations.
- Messages.
- Marketplace listings.
- Reports, if implemented.

Security requirements:

- Enable and verify Row Level Security where Supabase is used.
- Users must only access their own private assistants.
- Users must only access their own private conversations.
- Public listings must only expose explicitly published information.
- Never expose private instructions or conversation history through marketplace records.
- Verify ownership on the server.
- Never trust a user-supplied owner ID.
- Keep service-role credentials server-side.
- Validate inputs and outputs.
- Implement reasonable rate limits and abuse protections.

Do not overwrite an existing database or assume a migration has succeeded without checking.

# 13. COMMUNITY AND SHARING

The community marketplace is part of the intended product direction.

Users should eventually be able to:

- Publish their own assistants intentionally.
- Browse public assistants.
- Search by name, description and categories.
- Open assistant detail pages.
- Add or use community assistants.
- Report inappropriate listings where moderation is implemented.

Privacy must remain central.

An assistant must never become public automatically.

Do not expose its creator's private conversations or private account data.

# 14. TECHNOLOGY AND ARCHITECTURE

Inspect the existing implementation first.

The suggested technology direction includes:

- Next.js and TypeScript where suitable.
- Tailwind CSS.
- Reusable UI components.
- Supabase.
- Secure server-side model APIs.
- GitHub.
- Vercel or another suitable deployment platform.

These are recommendations, not permission to rewrite an existing working application.

Preserve the current framework if it is sound.

Prefer:

- Reusable components.
- Clear file organisation.
- Typed interfaces.
- Centralised design tokens.
- Well-separated frontend and backend responsibilities.
- Maintainable service abstractions.
- Sensible error handling.
- Clear documentation.

Avoid unnecessary dependencies and infrastructure costs.

# 15. RESPONSIVENESS, ACCESSIBILITY AND EXPERIENCE

The product must work across:

- Desktop.
- Laptop.
- Tablet.
- Mobile.

Pay particular attention to the homepage hero, navigation and brand mark on smaller screens.

The sculpture must scale intelligently rather than simply shrink until it becomes unreadable.

Accessibility requirements:

- Semantic HTML.
- Keyboard navigation.
- Visible focus states.
- Sufficient colour contrast.
- Proper input labels.
- Accessible controls.
- Reduced-motion support where appropriate.

Important application screens must include:

- Loading states.
- Empty states.
- Error states.
- Success states.
- Validation feedback.
- Missing configuration states.
- Mobile navigation behaviour.

Do not leave broken layouts, dead buttons or unexplained placeholders.

# 16. OUT OF SCOPE FOR THE IMMEDIATE REBRAND

Do not let future ideas interfere with the current task.

The following are future possibilities, not immediate requirements:

- Native desktop applications.
- Local model execution.
- Deep operating-system integrations.
- Broad computer-control access.
- Advanced autonomous agents.
- Creator monetisation.
- Marketplace payments.
- Complex multi-provider routing.
- Training foundation models.

Keep the architecture extensible, but do not implement these unless specifically requested.

# 17. IMPLEMENTATION PLAN

Work in the following order, adapting to the actual repository state.

## Stage 1 — Resume and inspect

- Inspect repository and Git state.
- Identify previous implementation progress.
- Identify current unfinished tasks.
- Confirm the existing application runs.
- Preserve all working functionality.
- Produce a concise status report.

## Stage 2 — Nexora rebrand

Prioritise this stage because the existing coding task is being resumed and the brand has changed.

- Replace customer-facing Quantanor branding with Nexora.
- Update wordmarks and navigation.
- Implement the new palette.
- Centralise the design tokens.
- Implement the Nexora Flow Mark or its appropriate placeholder.
- Update the homepage hero composition.
- Update relevant headings, copy and metadata.
- Check that the rebrand works responsively.

Do not unnecessarily rebuild unrelated application functionality.

## Stage 3 — Validate the existing product

- Check the landing page.
- Check navigation.
- Check authentication.
- Check dashboard.
- Check assistant creation.
- Check chat.
- Check backend integration.
- Identify broken or incomplete flows.

Do not mark features complete just because their screens exist.

## Stage 4 — Improve core functionality

Continue from the existing implementation.

Prioritise the actual missing features in the agreed product journey.

Do not rebuild working features.

## Stage 5 — Backend and AI verification

- Verify authentication.
- Verify database persistence.
- Verify permissions.
- Verify server-side model calls.
- Verify conversation history.
- Verify private/public boundaries.

## Stage 6 — Final testing

- Run linting.
- Run type checks.
- Run relevant tests.
- Run production build.
- Check responsiveness.
- Test the main user journeys.
- Check console errors and broken routes.

## Stage 7 — Documentation and handover

Update the README and relevant technical documentation.

Record:

- What was changed.
- What works.
- What remains incomplete.
- What is mocked.
- What requires credentials.
- What needs further design work.
- The next recommended implementation step.

# 18. DEFINITION OF DONE

The immediate Nexora rebrand is complete only when:

1. Customer-facing branding consistently says Nexora.
2. The old Quantanor branding is removed from relevant UI.
3. The new palette is consistently applied.
4. The Nexora Flow Mark has been implemented or its remaining asset dependency clearly documented.
5. The navigation displays the simplified symbol beside the NEXORA wordmark.
6. The homepage hero displays the full sculpture in the intended composition, or a clearly identified temporary asset placeholder.
7. The hero text remains readable.
8. Responsive layouts work.
9. Existing functionality has not been unnecessarily removed.
10. The application builds successfully.
11. No new critical errors have been introduced.

The wider product is complete only when its functional requirements have been independently implemented and tested.

# 19. HOW TO WORK AND REPORT

Work carefully and communicate clearly.

After each meaningful milestone, report:

- What you inspected.
- What you changed.
- Which files were modified.
- What actually works.
- Which tests were run.
- What failed.
- What still needs attention.
- The next implementation step.

Do not report successful implementation without evidence.

Do not make destructive changes without approval.

Do not spend excessive time polishing minor details while important functionality is unfinished.

If a decision is not specified, make a reasonable engineering decision, document it and continue unless it would materially change the product.

## START NOW

Resume the existing Nexora development task.

Inspect the current repository, identify the previous task's progress and preserve existing work.

Prioritise the Nexora rebrand, especially the visual identity, homepage hero, navigation and design system.

Then continue improving the existing product without restarting the project.

**The objective is to turn the existing draft into Nexora: a coherent, premium, functional AI platform with a distinctive identity and a maintainable technical foundation.**