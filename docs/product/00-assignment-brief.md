# 🚀 SalesDuo — AI Engineering Intern Assignment & Candidate Guide

> ⏰ **Submission Deadline:** **17th December 2026, up to 3:00 PM IST** *(Late or incomplete submissions will not be evaluated. Ensure all repository and video links have public viewing permissions enabled before submitting.)*

> 💡 **Quick Instructions for Candidates:** Review the assignment requirements below, build and deploy the full-stack AI application, and submit all **three mandatory links** (GitHub Repository, Deployed Application, and Architecture & Code Walkthrough Video) before the deadline.

---

## 🏢 About SalesDuo

SalesDuo is a full-service Amazon and eCommerce growth agency founded by former Amazon leaders, managing over \$3B in client revenue across 350+ brands. The platform combines human marketplace expertise with proprietary AI automation—such as its AI operating layer, Ethan—to manage Amazon SEO, catalog optimization, advertising, and retail signals at scale.

---

## 🛠️ Technical Assignment: AI-Powered Amazon Listing Optimizer

Build a full-stack web application that accepts an Amazon Standard Identification Number (**ASIN**), extracts the live product listing details, uses an AI model (Gemini, OpenAI, or similar) to optimize the listing copy, and tracks historical optimizations over time.

### 1\. Required Tech Stack

* **Frontend:** React.js  
* **Backend:** Node.js (e.g., Express.js)  
* **Database:** MySQL  
* **AI Model:** Gemini API, OpenAI API, or an equivalent LLM provider

### 2\. Core Functional Requirements

Your application must implement the following end-to-end capabilities:

* **ASIN Input & Live Data Fetching**

  * Provide an input field where a user enters an Amazon **ASIN** (e.g., `B08N5WRWNW`).  
  * Fetch the original product details directly from the Amazon product page via your Node.js backend, capturing the **Original Title**, **Original Bullet Points**, and **Original Product Description**.  
  * *Engineering Tip:* Handle anti-bot headers, missing fields, or DOM variations gracefully (e.g., using Cheerio, Playwright, or Puppeteer with proper headers and error handling).  
* **AI-Driven Listing Optimization**

  * Pass the extracted product context to your chosen AI model and generate structured output containing:  
    * **Improved Title:** Keyword-rich, readable, and aligned with Amazon title formatting best practices.  
    * **Rewritten Bullet Points:** Clear, concise, benefit-driven feature highlights.  
    * **Enhanced Description:** Persuasive, well-structured copy that remains compliant with Amazon policy (avoiding unverified claims or prohibited promotional phrases).  
    * **Keyword Suggestions:** 3–5 high-intent new keyword suggestions tailored to the product.  
* **Side-by-Side Comparison UI**

  * Display both the **Original Listing** and the **AI-Optimized Listing** side-by-side in a clean, responsive React interface so reviewers can easily compare titles, bullet points, descriptions, and suggested keywords.  
* **MySQL Persistence & Optimization History**

  * Store every run in a MySQL database associated with its ASIN, saving both the fetched details and the optimized outputs (title, bullets, description, keywords, and timestamps).  
  * Build a **History View** in the UI so users can view past optimizations for each ASIN and track improvements over time.

---

## 📖 Documentation (`README.md`) Requirements

Include a concise, well-structured `README.md` at the root of your repository covering:

* **Local Setup & Environment Configuration:** Step-by-step instructions to install dependencies, initialize the MySQL schema/migrations, configure `.env` keys, and start both the Node.js and React servers.  
* **Data-Fetching Approach:** How your backend extracts Amazon ASIN pages reliably and handles edge cases or fallback scenarios.  
* **Prompt Engineering & Reasoning:** The exact prompts used, why you structured them that way (e.g., enforcing JSON output, ensuring compliance), and key design trade-offs.

---

## 📊 Evaluation Criteria

Submissions will be evaluated across five key dimensions:

* **Data Fetching & AI Integration:** Reliability of Amazon ASIN data extraction, structured AI output parsing, and quality/compliance of the generated listing copy.  
* **Code Quality & Structure:** Clean, modular architecture across Node.js and React (separation of controllers, services, database queries, and UI components) with proper error handling.  
* **Storage & Retrieval of History:** Well-structured MySQL schema, timestamped versioning per ASIN, and smooth history retrieval in the UI.  
* **README & Reasoning:** Clear setup documentation, thoughtful prompt design, and sound engineering rationale.  
* **Architecture & Codebase Walkthrough:** Clarity in explaining your system architecture, end-to-end data flow, and code implementation during your video walkthrough.

---

## 📤 Mandatory Submission Deliverables

Candidates must submit **all three links** listed below on or before **17th December 2026, 3:00 PM IST**. Incomplete submissions or inaccessible links (private repositories or restricted video permissions) will not be evaluated.

| Deliverable | Requirement Details | Expected Format |
| :---- | :---- | :---- |
| **1\. GitHub Repository URL** | Public GitHub repository containing `/frontend` (React), `/backend` (Node.js), MySQL schema/migration scripts, `.env.example`, and a complete `README.md`. | `https://github.com/username/repo-name` |
| **2\. Deployed / Hosted Project Link** | Live working URL where reviewers can enter an ASIN, run an optimization, and inspect stored history (e.g., Vercel/Netlify for React \+ Render/Railway/AWS for Node.js & MySQL). | `https://your-live-app-url.com` |
| **3\. Screen Recording Link** | A **5–10 minute** screen & voice walkthrough (Loom, YouTube Unlisted, or Google Drive with *"Anyone with the link can view"* enabled). | `https://loom.com/share/...` or Drive URL |

### 🎥 What You Must Cover in Your Screen Recording

Structure your video walkthrough into these three segments:

1. **System Architecture Overview (1–2 mins):** Explain how your React frontend, Node.js API, Amazon page fetcher, AI model integration, and MySQL database interact.  
2. **End-to-End Live Workflow Demo (2–3 mins):** Enter a real Amazon ASIN on your deployed app, demonstrate live product fetching and AI optimization, walk through the side-by-side comparison UI, and show historical runs retrieved from MySQL.  
3. **Codebase & Prompt Deep-Dive (3–5 mins):** Walk through your repository structure, scraping/fetching logic, AI prompt design and response parsing, MySQL schema/queries, and how you handled edge cases.

---

## ✅ Pre-Submission Candidate Checklist

- [ ] Node.js backend fetches Title, Bullet Points, and Description directly from an Amazon product page by ASIN.  
- [ ] AI model generates an improved title, rewritten bullets, compliant description, and 3–5 new keyword suggestions.  
- [ ] React UI displays Original vs. Optimized versions side-by-side clearly.  
- [ ] MySQL database stores all fetched and optimized fields with timestamps and supports viewing optimization history per ASIN.  
- [ ] No API keys or secrets are committed to Git (`.env.example` is included).  
- [ ] `README.md` clearly explains local setup, database initialization, prompt design, and reasoning.  
- [ ] Hosted project URL is live, connected to the production backend/database, and tested in an incognito window.  
- [ ] Screen recording covers **Architecture**, **End-to-End Workflow**, and **Codebase Walkthrough**, with public viewing permissions enabled.  
- [ ] All three links submitted prior to **17th December 2026, 3:00 PM IST**.