// Help & FAQs content. who: 'all' | 'rm' (anyone with a client book) | 'lead' (admin, head, management, branch manager) | 'ops'.
// link: [label, path] opens the page the answer talks about.
export const FAQ = [
  { cat: 'Getting started', who: 'all', items: [
    ['What is Sangam?', 'Sangam is UpperCrust’s CRM for the mutual fund team. Every client, their SIPs, your calls, quarterly reviews, tickets to operations and your growth numbers live here, refreshed from the NJ reports.'],
    ['Where do I start each morning?', 'Open Today. It shows what changed in the latest NJ report, birthdays, bounced SIPs and the first calls worth making. Then work through To-do.', ['Open Today', '/today']],
    ['How do I find a client quickly?', 'Press Ctrl+K (or tap “Jump to…” in the menu) and type a name, PAN or mobile. You can also jump to any page the same way.'],
    ['What does the “+ New” button do?', 'From any page: log a call or meeting, record a quarterly review, add a task, add a lead or raise a ticket — without leaving what you are doing.'],
    ['Can I use Sangam on my phone?', 'Yes. Open the same address in your phone browser. For one-tap access, use “Add to Home Screen” from the browser menu.'],
    ['Is there a walkthrough of all features?', 'Yes — the guided tour on this page takes about two minutes and walks you across the real screens.'],
  ] },
  { cat: 'Team feed', who: 'all', items: [
    ['What is the Team feed?', 'One place for the whole firm: news, wins, events and client meetings. Everyone can post, react and comment.', ['Open Team feed', '/feed']],
    ['How do I invite everyone to a meeting?', 'Team feed → Event. Add a title, time and place. Everyone gets an alert and taps Going, Maybe or Can’t go — you see who is coming.'],
    ['Can a colleague join my client meeting?', 'Yes. Post it as a Client meeting with the time and client. Anyone free taps “I can join” and you get an alert.'],
    ['Where do I see what’s coming up?', '“Coming up” on the Team feed lists events and client meetings for the next two weeks. Today also shows anything happening today.'],
    ['Can I delete or pin a post?', 'You can remove your own posts. Leadership can remove any post and pin important ones to the top.'],
    ['Why did Sangam post about me?', 'Sangam posts milestones by itself: crossing an AUM or SIP-book mark, a big new SIP, investment or client, hitting a monthly target, winning a contest, a clean SIP month, meeting every client in a quarter, and birthdays and work anniversaries. You get an alert when it happens.'],
    ['When do milestone posts appear?', 'Right after the admin uploads a client report (business milestones and targets), and at 9 am each day (birthdays, anniversaries, targets, clean SIP months, reviews). Each milestone is posted only once, and if an upload is undone its posts are removed too.'],
    ['Do milestone posts show client names?', 'No. They show the amount and the RM, never the client.'],
    ['Can we change the amounts or switch a milestone off?', 'Yes — the admin can, in Settings → Milestones.'],
  ] },
  { cat: 'Clients and data', who: 'all', items: [
    ['Where does client data come from?', 'From the NJ Investor List, uploaded every month by the admin. AUM, live SIP, RM, birthdays and contact details refresh with each upload. Anything you type yourself (a corrected mobile, notes, other products) is never overwritten.'],
    ['Why does a client show under the wrong RM?', 'Sangam follows the RM name in the NJ report. If a client should sit with someone else, ask your admin — they can move it in Cockpit → Move clients, and the move stays even after the next upload.'],
    ['What counts as a “client”?', 'Anyone with money invested or a live SIP. People on the NJ list with zero balance and no SIP are kept, but not counted.'],
    ['How do I add FD, PMS, insurance or other products for a client?', 'Open the client → Wealth tab → add the product. It then shows on the client’s Wealth card and in cross-sell gaps.', ['Open clients', '/clients']],
    ['What is the Wealth card?', 'A one-page summary of a client’s (or family’s) full wealth — mutual funds plus everything you added — ready to print or share as a PDF. Open a client and tap “Wealth card”.'],
    ['How do I see a client’s mobile or PAN?', 'Open the client and tap reveal. Contact details are stored encrypted and each reveal is recorded.'],
    ['Can I download my client list?', 'Yes — the Excel button on any list. Every download is recorded, including whether it had mobile numbers or PAN.'],
  ] },
  { cat: 'Daily work', who: 'rm', items: [
    ['What are Suggested calls?', 'Calls Sangam works out from the NJ data: SIP bounced or stopped, money redeemed, no SIP on a large book, step-up due and more. Each says why, so you know what to talk about.', ['Open To-do', '/todo']],
    ['How do I close a suggested call?', 'Log the call, then mark it Won (the client acted) or Lost. Untouched calls expire after a while so the list stays fresh.'],
    ['Where do tasks from my manager show?', 'To-do → My tasks. Actions agreed in your review meeting also land here, with their due dates.'],
    ['Why should I log every call?', 'Logged calls feed your contact reach, your book health score and the “not spoken to in 90 days” list. Calls not logged don’t count anywhere.'],
    ['What are call lists?', 'Ready lists under My growth → Call lists: PMS prospects, SIP anniversaries for step-ups, family members without an account, asset-mix talks, clients sitting on a loss, birthdays.', ['Open call lists', '/growth?tab=lists']],
  ] },
  { cat: 'SIPs', who: 'all', items: [
    ['Where do I see bounced SIPs?', 'SIPs → Bounces. Each bounce shows the reason (low balance, mandate, KYC…), who should act — you or operations — and a ready WhatsApp message.', ['Open SIP bounces', '/sips?tab=bounces']],
    ['What happens after I follow up a bounce?', 'Mark the outcome on the bounce. If it needs paperwork, raise a ticket to operations from the same screen.'],
    ['What is “Closed SIPs”?', 'Clients whose SIPs stopped this financial year, biggest first — the win-back list.', ['Open closed SIPs', '/sips?tab=closed']],
    ['What is “Next 7 days”?', 'SIP debits coming up this week, with clients who bounced before flagged — remind them before the date.'],
  ] },
  { cat: 'Quarterly reviews', who: 'rm', items: [
    ['How do I record a quarterly review?', 'Reviews → pick a client from “Still to meet” → record the meeting, answer the questions and tick the products they hold. Or use + New → Record a quarterly review.', ['Open reviews', '/reviews']],
    ['How late can I log a meeting?', 'Up to 45 days after it happened.'],
    ['Why was my review flagged?', 'Leaders verify some reviews with a quick call to the client. If it couldn’t be confirmed it shows as flagged — talk to your manager.'],
  ] },
  { cat: 'Tickets', who: 'all', items: [
    ['How do I raise a ticket?', 'Tickets → Raise, or + New → Raise a ticket. Send it to operations (pick the category) or to any colleague. Attach forms or screenshots.', ['Open tickets', '/requests']],
    ['What do the ticket states mean?', 'Open → In progress → Waiting (on the client or AMC, the SLA clock pauses) → Resolved → Closed. You close it once you confirm it’s done, and can rate the help you got.'],
    ['Can I edit or withdraw a ticket?', 'Yes. The person who raised it can edit the details, close it early if it got sorted, or withdraw it if it was raised by mistake.'],
    ['How do I know a ticket needs me?', 'The Tickets item in the menu shows a count, and you get an alert (the bell).'],
  ] },
  { cat: 'Growth and targets', who: 'rm', items: [
    ['What is on My growth?', 'Your book, sales, SIP starts, momentum and effort on one page, with tabs for call lists, leaderboard, targets, review meetings and contests.', ['Open My growth', '/growth']],
    ['What is the book health score?', 'A 0–100 score from six parts of 20 points each: SIP reach, contact reach, spread beyond the top 10 clients, clients in profit, products beyond MF and SIP discipline. Each part shows what full marks needs.'],
    ['Who sets my targets?', 'Your manager or admin, month by month. Progress updates with each NJ upload and with the calls and reviews you log.'],
    ['What is a review meeting?', 'A one-to-one with your leader on your numbers. Notes, rating and agreed actions show under My growth → Review meetings; the actions also appear in your tasks.', ['Open review meetings', '/growth?tab=meetings']],
  ] },
  { cat: 'Leads and cross-sell', who: 'rm', items: [
    ['How do I add a new prospect?', 'Leads → New lead, or + New → New lead. Move it along: new → contacted → meeting → proposal → won or lost.', ['Open leads', '/leads']],
    ['What is Cross-sell?', 'Clients missing a product — insurance, PMS, FD and more — based on what is recorded for them. Pick a product to get the list.', ['Open cross-sell', '/cross-sell']],
  ] },
  { cat: 'For leaders', who: 'lead', items: [
    ['Where do I see the whole team?', 'Cockpit → RM grid: every RM on every measure, green for the top quarter and red for the bottom quarter. Team has the leaderboard, discipline and targets.', ['Open Cockpit', '/cockpit']],
    ['How do I run a review meeting with an RM?', 'Cockpit → RM grid → click the RM. You get their scorecard, strengths and concerns, trends, SIPs, clients to discuss and past actions. Save notes and agreed actions — they become the RM’s tasks.'],
    ['How do I move clients between RMs?', 'Cockpit → Move clients. Pick whose clients, tick them (or move all), choose the new RM. The move survives NJ uploads; “Back to NJ mapping” undoes it.', ['Move clients', '/cockpit?tab=move']],
    ['How do I set targets for everyone at once?', 'Cockpit → Bulk targets: one month, one measure, one number, many RMs. Fine-tune one RM in Team → Targets.'],
    ['What is a Senior relationship manager?', 'An RM with their own book who can also see how the RMs reporting to them are doing (My team, and their growth, SIPs and call lists). Set “Reports to” for the junior RMs in Settings → People.'],
    ['Can I see an RM’s own screens?', 'Yes — the eye button in the RM grid opens their growth page; SIPs and call lists have an RM picker too.'],
    ['Who downloaded client data?', 'Cockpit → Downloads lists every Excel download in the last 90 days, flagged when it had mobile, PAN or email.'],
  ] },
  { cat: 'Data uploads', who: 'lead', items: [
    ['Which reports do I upload, and in what order?', 'Each month: 1 Investor List, 2 SIP report, 3 Business Insight (a cross-check only), 4 Processed Transaction Detail (both the purchase and the redemption side). NJ data upload has a tab for each.', ['Open NJ data upload', '/data']],
    ['Where do I see redemptions, SWP and STP?', 'On the Transactions page, once the Processed Transaction Detail report is loaded. Pick a period and an RM, click a kind to list its transactions, and download them to Excel.', ['Open Transactions', '/transactions']],
    ['I dropped a file in the wrong tab.', 'No problem — Sangam reads the file, works out which report it is and moves you to the right tab.'],
    ['An upload was wrong. Can I undo it?', 'Yes. The latest upload has an Undo button. Data goes back to the previous report; calls nobody has worked on are closed.'],
    ['Why was my upload rejected?', 'Usually because a report with the same or a newer date is already loaded. Undo the latest one first if it was wrong.'],
  ] },
  { cat: 'Operations', who: 'ops', items: [
    ['Where is my queue?', 'Today shows tickets assigned to you and anything close to its SLA. Tickets has the full list.', ['Open tickets', '/requests']],
    ['When does the SLA clock pause?', 'While a ticket is waiting on the client or on the RM. It keeps running while waiting on an AMC. Move it back to In progress when work resumes.'],
    ['The RM hasn’t sent the documents. What do I do?', 'Open the ticket, write what you need (for example “signed redemption form”) and press Waiting on RM. The RM is alerted and the SLA clock stops. When the RM replies or attaches a file on the ticket, it comes back to you by itself.'],
    ['Why do some tickets always come to me?', 'The admin can name who handles each request type in Settings → Request types. New tickets of that type go to whichever of those people is least busy. A type with nobody named goes to the whole ops team.'],
    ['Someone asked me to do something in person. Where do I note it?', 'In My to-do. Type the task in the box at the top, pick who gave it to you and when it is due, and press Add task. It takes a few seconds.', ['Open My to-do', '/my-todo']],
    ['How do I show progress on a task?', 'Tap the task. Break it into steps and tick them off (progress follows), or slide “How far along”. Write what is pending in “Waiting on someone?” and add updates as you go. Everything is kept in its history.'],
    ['I do the same task every week or month. Do I type it again?', 'No. Open the task, Edit details, and set Repeats to every day, week or month. When you finish it, the next one is added with the same steps, unticked.'],
    ['Can I pass a task to a colleague in operations?', 'Yes. Open it, Edit details, and choose Who does it. They get an alert. You can also link a task to a client or a ticket there.'],
    ['Does the person who gave me the task know when it is done?', 'Yes, if they are in Sangam. They get an alert when you note the task down and again when you tick it off.'],
    ['Can the ops manager see everyone’s tasks?', 'Yes. The ops manager can switch My to-do to “Ops team” to see every open task, who has it and what is overdue, and can move a task to someone else.'],
  ] },
  { cat: 'Account and security', who: 'all', items: [
    ['I forgot my password.', 'Ask your admin to reset it. You’ll get a temporary password and set your own the first time you sign in.'],
    ['What makes a valid password?', 'At least 10 characters, with letters and numbers.'],
    ['How do I change my password?', 'Account (the person icon at the bottom of the menu) → change password.', ['Open account', '/account']],
    ['Why was I locked out?', 'Too many wrong passwords in a row. Wait a few minutes or ask your admin.'],
  ] },
];

export function audienceOf(user, can) {
  if (['ops_manager', 'ops_executive'].includes(user?.role)) return 'ops';
  if (can('analytics.team')) return 'lead';
  return 'rm';
}

// Leaders also see the RM answers; everyone sees 'all'.
export const seesFaq = (aud, who) => who === 'all' || who === aud || (aud === 'lead' && who === 'rm');
