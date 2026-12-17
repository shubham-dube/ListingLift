# AI-assisted development log

ListingLift was built with an AI coding agent (Claude Code), directed by the project owner. This file records **how** the work was directed, so a reviewer can see which decisions were the owner's and how the process was set up.

- **Part 1** has the owner's actual prompts, verbatim. Spelling is kept as typed and only the attachment path was shortened.
- **Part 2** has prompt templates for continuing the work. They were written afterwards as templates and are **not** part of the history.

## How the work was run
1. **Process first.** Prompt 1 set the working agreement: research → PRD → DB design → module-by-module design docs → plan → implement → test → refine → commit. Handover docs are kept current so any session can resume (`docs/process/WORKFLOW.md`, `docs/HANDOVER.md`).
2. **Owner decisions are recorded as ADRs.** Stack, Postgres/Supabase instead of MySQL, Anthropic as the default model, and hosting are in `docs/decisions/0002-tech-stack.md`.
3. **Review gates.** The DB design was approved before any code (prompt 3). The owner then asked for research into how established tools get Amazon data, which became `docs/research/02-amazon-data-acquisition.md` and ADR-0004.
4. **Authorship.** All commits are authored by the owner through the repo-local git config, at the owner's request (prompt 1, point 6).
5. **Honesty rules for the agent.** No live Amazon or LLM calls in the test suite. Anything not verified live is marked as such in `docs/process/LIVE-TEST-REPORT.md`, and demo data is watermarked in videos.

## Part 1: the owner's prompts (verbatim)

### 1. Kick-off (assignment brief attached)
> [assignment brief attached] Read the Assignment attached. Actually we need to build this project as a product.
> We will not be building it just for fun or something. i want to build a production ready system .
>
> I want you to do the following:
>
> 1. Research on problem statement and features given.
> 2. Then after we finalize what we gonna build, we will be moving forward to write a PRD document for our complete system which must be production grade, scalable and follow all the industry best practices. think accoringly and write accorindgly.
> 3. Then comes to writing part, then we will be planning that how we will be working means we will be working one by one such that we will work deeply onto one thing and make  sure the quality. We will be first designing the db, finalizing them and then moving to implementation once by one with thei design doc.
> 4. Then comes to how to work. you can plan for each thing you work and then start working on it accorindg to the plan and design after finalization and after completion. you can simply write tests, test the complete thing whatever you written or built, see teh end resuilts if posisble and applciable and then refine if needed and then after done commit.
> 5. We need to commit incremently where we are working and push. we don't need to make very un necessary rbanches. youc an directly push to main or whatever is ideal.
> 6. I want that commit must be from my name and author not the claude. I want that all these important things you will save in repo. all the things like how to work. how to resume working.
> 7. I will provide with you the api and all. also you need to build system in such a way that it is modular, prodcution grade, scalable and plugable where possible. You need to think what are the best practises followed while creating a foilder structure, working in any fiel ., any module, any agent or anything.
> 8. For the UI, we will be desinging first and then after finalization of design, we will be implementing. also design in such a way that there must be very good UX, good looking, beautiful UI and some innovations where possible, also look at other websites for any reference, just saying, don't exactly copy them.
>
> Write docuemnts incrementally whiel working, like architecture and plans and all also handover document etc such that when resuming the working or working next. you must know everything beforehand and take the context automatically.
>
> So start working on it

### 2. Stack and scope decisions
> 1. Shubham Dubey with your email is correct
> 2. YOu can create one repo.
> 3. You proposed plan is good, we need to first complete what assignment needs withs some good enhancements to make it work at the best. Tech stack decision would be Next.js, node.js, express or fastify whichever fits best here, with proeprr zod, and other things in backend, db wise, postgres which can be connected to supabase, migrations as well proper, llm will be gemini and anthropic for now and anything can be added later, also complete cost tracking will be there for now little bit, I will host it. first build it, we will host next.js on vercel and backend on gcloud.
> 4. anthropic will be default
> 5. as i told in point 3.
>
> So start working on it one by one , think about the architecture design very carefullya nd db design also very carefully, it must be production grade, scalable, reliable and robust, and must suffice all use cases with un necessary fields and tables not be there. think about it carefully.

### 3. DB approval and Amazon data research
> https://github.com/shubham-dube/ListingLift - Repo.
>
> The DB design is good. But in the architecture we need to think how we will get the amazon data correctly, fo that I want you to research how other websites do this and what is the ideal way of doing it.
> then start working on it from end to end. and then i will review and we can move forward.

### 4–6. API key setup
> Request Anthropic key

> yes add api.anthropic.com to allowed hosts. also ask me key again

> i added key. you can check and verify everything that works or not

### 7. Ship it
> Do anything you want. you ahve my permission. also make a video from key may be with proper voice . a demo video and make this complete production ready and dpeloyment ready. such that i clone and run one command it deploys my backend. and complete everything live tested as well.

### 8. RAG question
> IS THERE ANY USE OF RAG HERE FOR ANYTHING TO MAKE IT MORE BETTER OR ITS FINE WITH THI

The answer was "not needed for v1". Every input fits in one prompt. Retrieval that would help later: competitor listings for keyword grounding, per-category rule tables, and uploaded spec sheets (pgvector).

### 9. Completeness check
> IS EVERYTHING THERE IN REPO, WHAT THEY ASKED, MY PROMPTS WHICH CAN GO THERE AND MADE UP PROMPTS IF YOU CAN ADD OR ANY OTHER THING

This prompt produced this file, `docs/PROMPTS.md` and the requirement map in the README.

## Part 2: prompt templates for continuing the work
*Templates, not history.* Each one assumes the agent reads `CLAUDE.md` and `docs/HANDOVER.md` first.

**Resume work**
> Read CLAUDE.md, docs/HANDOVER.md and docs/process/WORKFLOW.md. Summarize the current state and the next step in five lines, then continue with the next step. Follow the plan → implement → test → refine → commit loop and update the handover at the end.

**Finish the live test**
> The ANTHROPIC_API_KEY is in the environment. Follow docs/process/LIVE-TEST-REPORT.md "To finish": run the five inputs, fill in the results table (status, scores, issues, repair calls, tokens, cost, served model), judge the output against Amazon's rules, fix real bugs with tests, and commit.

**Add a marketplace**
> Add amazon.fr as a marketplace. Write a short design note first (selectors, language, currency in prices), then update packages/shared/src/marketplaces.ts, add a saved fixture page with parser tests, and update the README marketplace list.

**Prompt change**
> Propose prompt v2 for <problem>. Create prompts/v2.ts (keep v1 unchanged), bump PROMPT_VERSION, run the optimizer tests, regenerate docs/PROMPTS.md, and compare v1 vs v2 scores on the saved fixtures before switching the default.

**Add a retrieval step (from prompt 8)**
> Design a `ContextProvider` port that adds per-category Amazon rules to the prompt and validator. Write docs/design/06-category-rules.md for approval before any code.

**Release**
> Run pnpm test, then DRY_RUN=1 pnpm deploy:backend and review the commands. Deploy for real, open the frontend in an incognito window, run one optimization end to end, and record the results in the handover.
