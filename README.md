# Fashion BD Shop — চ্যাটবট

ফেসবুক পেজের মেসেঞ্জার আর হোয়াটসঅ্যাপ বিজনেস — দুই চ্যানেলের কাস্টমারদের
একই বট বাংলা ভাষায় উত্তর দেয়। দাম, ডেলিভারি, অর্ডার, দরদাম — সব দোকানের
নিজের নিয়ম মেনে। কোনো দাম বট নিজে বানায় না; দাম আসে দোকানের ওয়েবসাইটের
প্রোডাক্ট তালিকা থেকে।

> **এই বট মার্কেটপ্লেসের ব্যক্তিগত প্রোফাইল চ্যাটে কাজ করে না।**
> ফেসবুকের অফিসিয়াল নিয়মে অটো-রিপ্লাই শুধু ফেসবুক **পেজের** ইনবক্স আর
> হোয়াটসঅ্যাপ বিজনেস নম্বরে চলে। মার্কেটপ্লেসে প্রোফাইল থেকে বিক্রি করলে
> সেখানে এই বট যুক্ত করা যাবে না — সেজন্যই পেজ + হোয়াটসঅ্যাপ বানানো হয়েছে।

---

## বট যা যা পারে

- **দাম জানতে চাইলে** — ক্যাটালগের আসল দাম বলে, তারপর
  “ডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন” + ওই পণ্যের ওয়েবসাইট লিংক দেয়।
  একই নামের একাধিক পণ্য থাকলে কোনটি, তা জিজ্ঞেস করে।
- **ছবি** — ওয়েবসাইট থেকে পাওয়া পণ্যের ছবি মেসেঞ্জারে ছবি হিসেবে আর
  হোয়াটসঅ্যাপে ক্যাপশনসহ ছবি হিসেবে পাঠায়। যে পণ্যের ছবি ওয়েবসাইটের
  ফিডে নেই, তার ওয়েবসাইট লিংক দেয় — সব ছবি সেখানেই দেখা যায়।
- **ডেলিভারি** — সময় ৩–৪ দিন; ঢাকার ভেতরে ৭০ টাকা, বাইরে ১৩০ টাকা;
  ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে চেক করে পেমেন্ট)।
- **অর্ডার** — ধাপে ধাপে তথ্য নেয় (পণ্য → সাইজ → পরিমাণ → নাম → মোবাইল →
  ঠিকানা → কনফার্ম)। সাইজ নেই এমন পণ্যে দোকানের no-size ফর্ম, সাইজ আছে
  এমন পণ্যে sized ফর্ম ব্যবহার করে। কনফার্ম হওয়া অর্ডার
  `data/orders.json`-এ জমা হয় (অর্ডার নম্বরসহ)।
- **দরদাম** — তালিকার দামের নিচে কখনো যায় না। ১০০০ টাকার বেশি দামের
  পণ্যে সর্বোচ্চ ৫০ টাকা ছাড়, ছোট পণ্যে কোনো ছাড় নেই।
- **মানুষের সাহায্য** — “অপারেটর/মানুষ/কল” বললে বা বট না বুঝলে ভদ্রভাবে
  জানায় যে প্রতিনিধি শীঘ্রই উত্তর দেবেন, আর অনুরোধটি
  `data/handoffs.json`-এ লিখে রাখে।

## ওয়েবসাইটের সাথে সংযোগ (Website connection)

বটের ক্যাটালগ দুই স্তরে কাজ করে:

**১. লাইভ সিঙ্ক — ওয়েবসাইটের পাবলিক ফিড থেকে (কোনো লগইন লাগে না)**
দোকানের সাইটটি Blogger সাইট। এর পাবলিক JSON ফিড
`https://fashon-bd-shop.blogspot.com/feeds/posts/default?alt=json`
থেকে বট প্রতি ঘণ্টায় (চালু হওয়ার ৫ সেকেন্ড পর প্রথমবার) পণ্যের তথ্য
আনে: নাম, দাম (লেবেলে `বিক্রয়|বাজারমূল্য`), ক্যাটাগরি, পণ্যের সব ছবি
ও পণ্যের পেজের লিংক। এই ফিডে প্রথম **৭টি** পণ্য আছে — এগুলোর দাম, ছবি
ও লিংক বট সবসময় ওয়েবসাইটের সাথে মিলিয়ে রাখে।

**২. লোকাল ফলব্যাক — `data/products.json` (১০৪টি পণ্য)**
ফিডে নেই এমন বাকি ৯৭টি পণ্য (অ্যাডমিন প্যানেল থেকে যোগ করা) এই ফাইল
থেকে আসে। ফাইলটি `workspace/user/files/fashion-bd-shop-products.md`
থেকে তৈরি (`python3 scripts/generate_products.py` দিয়ে আবার তৈরি করা যায়)।
ওয়েবসাইটে পৌঁছানো না গেলে বট এই ফাইল দিয়েই উত্তর দিতে থাকে — কখনো থামে না।

**৩. অ্যাডমিন ব্যাকএন্ডের সম্পূর্ণ লাইভ সিঙ্ক — এখনো বন্ধ (যা দরকার)**
বাকি ৯৭টি পণ্য হোমপেজে JavaScript দিয়ে অ্যাডমিন ব্যাকএন্ড থেকে আসে।
সেই ব্যাকএন্ডের ডেটার ঠিকানা (URL) পাবলিকভাবে দেখা যায় না; অ্যাডমিন
প্যানেলে লগইন না করে তা জানা সম্ভব নয় — আর এই বট কখনো অ্যাডমিন
প্যানেলে লগইন করে না। সুতরাং এখনো যা বাকি, তা শুধু দোকানের মালিকই দিতে
পারবেন: অ্যাডমিন ব্যাকএন্ডের **পাবলিক JSON এন্ডপয়েন্ট** (যেমন Firebase
Realtime Database হলে `https://<project>.firebaseio.com/products.json`)।
সেটা পেলেই `.env`-এ `WEBSITE_DATA_URL=`-এ বসিয়ে দিন — বট প্রতি ঘণ্টায়
সেখান থেকেও পণ্য এনে ক্যাটালগে মিলিয়ে নেবে, কোড বদলাতে হবে না।
এন্ডপয়েন্টের ফরম্যাট: JSON অ্যারে (বা `{"products": [...]}`), প্রতিটি
পণ্যে `name`, `sale`/`price`, `market`, `category`, `sizes`, `colours`,
`images` (URL-এর অ্যারে), `website`/`link` ফিল্ড থাকলেই চলবে।

হাতে সিঙ্ক চালাতে: `POST /api/sync` (`.env`-এ `ADMIN_TOKEN` সেট করা
থাকলে `x-admin-token` হেডার লাগবে)। বর্তমান ক্যাটালগ দেখতে:
`GET /api/products`।

## চালানো (লোকাল)

```bash
npm install
cp .env.example .env   # তারপর .env-এ টোকেনগুলো বসান
npm start              # http://localhost:3000
```

টোকেন ছাড়াও সার্ভার চলে — তখন **ড্রাই-রান মোড**: উত্তর লগে দেখা যায়,
কাউকে মেসেজ পাঠানো হয় না। এতে নিরাপদে পরীক্ষা করা যায়।

## curl দিয়ে পরীক্ষা

```bash
# সার্ভার ও ক্যাটালগের অবস্থা
curl http://localhost:3000/

# ওয়েবহুক ভেরিফিকেশন (Meta যেভাবে যাচাই করে)
curl "http://localhost:3000/webhook/messenger?hub.mode=subscribe&hub.verify_token=fashion-bd-shop-verify&hub.challenge=hello123"
# -> hello123

# মেসেঞ্জার মেসেজের ভান করে পরীক্ষা (টোকেন ছাড়া ড্রাই-রান: লগে উত্তর দেখা যাবে)
curl -X POST http://localhost:3000/webhook/messenger \
  -H 'Content-Type: application/json' \
  -d '{"object":"page","entry":[{"messaging":[{"sender":{"id":"TEST123"},"message":{"text":"OLEVS 9931 ঘড়ির দাম কত"}}]}]}'
# -> 200 OK, সার্ভার লগে: [dry-run] messenger -> TEST123: OLEVS 9931 ... — ৭০০ টাকা।

# হাতে ওয়েবসাইট সিঙ্ক চালানো
curl -X POST http://localhost:3000/api/sync
```

## Render-এ ডিপ্লয় (ফ্রি)

1. এই ফোল্ডারটি GitHub-এ পুশ করুন।
2. Render ড্যাশবোর্ড → New → Web Service → রিপোটি যুক্ত করুন
   (অথবা `render.yaml` দিয়ে Blueprint)।
3. Environment-এ `.env.example`-এর ভ্যারিয়েবলগুলো বসান।
4. Deploy হয়ে গেলে `https://<আপনার-সার্ভিস>.onrender.com` পাবেন — এই
   URL-ই Meta-তে ওয়েবহুক URL হিসেবে ব্যবহার করবেন।
5. মনে রাখবেন: Render ফ্রি টিয়ারে সার্ভার কিছুক্ষণ নিষ্ক্রিয় থাকলে ঘুমিয়ে
   যায়; প্রথম মেসেজে কয়েক সেকেন্ড দেরি হতে পারে। `data/orders.json`
   Render-এর ডিস্কে থাকে — নিয়মিত ব্যাকআপ নিন (ভবিষ্যতে ডেটাবেসে নেওয়া যাবে)।

## শুধু মালিকের করতে হবে (Meta ডেভেলপার কনসোলে)

এই ধাপগুলোতে মালিকের নিজের ফেসবুক অ্যাকাউন্ট লাগে — বট এগুলো করতে পারে না:

1. **Meta App তৈরি**: https://developers.facebook.com/apps → Create App
   (ধরন: Business) → App Secret নোট করুন → `.env`-এ `APP_SECRET`।
2. **Messenger যুক্ত করা**: App-এ Products → Messenger → Set up।
   `VERIFY_TOKEN` নিজে ঠিক করুন (`.env`-এর মতোই)।
3. **Facebook Page**: Fashion BD Shop-এর পেজ তৈরি/দাবি করুন, App-এর
   Messenger সেটিংসে পেজটি যুক্ত করুন → Page Access Token নিন →
   `.env`-এ `PAGE_ACCESS_TOKEN`।
4. **Webhook**: Messenger → Webhooks → Edit Callback URL:
   Callback URL `https://<সার্ভিস>/webhook/messenger`, Verify Token উপরেরটি।
   Subscribe করুন: `messages`, `messaging_postbacks`।
5. **WhatsApp যুক্ত করা**: Products → WhatsApp → Set up → হোয়াটসঅ্যাপ
   বিজনেস নম্বরটি যুক্ত/ভেরিফাই করুন → Permanent Token →
   `.env`-এ `WHATSAPP_TOKEN`, Phone Number ID → `WHATSAPP_PHONE_NUMBER_ID`।
6. **WhatsApp Webhook**: WhatsApp → Configuration → Webhook URL
   `https://<সার্ভিস>/webhook/whatsapp`, একই Verify Token; Subscribe:
   `messages`।
7. **App Review**: শুধু নিজের পেজ/নম্বরে পরীক্ষা করলে Advanced Access
   লাগে না; অন্যের পেজে চালাতে হলে Meta-র রিভিউ লাগে (সাধারণত পরে)।
8. **২৪ ঘণ্টার নিয়ম**: মেসেঞ্জার/হোয়াটসঅ্যাপে কাস্টমারের শেষ মেসেজের
   ২৪ ঘণ্টার মধ্যে উত্তর দিতে হয়। ২৪ ঘণ্টা পেরিয়ে গেলে ফেসবুক ফ্রি-ফর্ম
   উত্তর নেয় না — বট তখন এরর লগ করে, আবার মেসেজ এলে উত্তর দেয়।

## ফাইল গঠন

```
server.js                  Express সার্ভার + ওয়েবহুক রুট
src/config.js              .env থেকে সেটিংস পড়া
src/catalog.js             ক্যাটালগ লোড + পণ্য খোঁজা/মেলানো
src/website.js             ওয়েবসাইট লাইভ সিঙ্ক (Blogger ফিড + ঐচ্ছিক ব্যাকএন্ড)
src/engine.js              উত্তরের মস্তিষ্ক (ইনটেন্ট, অর্ডার ফ্লো, দরদাম)
src/senders.js             Messenger / WhatsApp-এ পাঠানো
src/store.js               অর্ডার ও handoff লগ (JSON ফাইল)
data/products.json         লোকাল ক্যাটালগ (১০৪ পণ্য)
data/products.live.json    লাইভ সিঙ্কের পর মিলিত ক্যাটালগ (অটো তৈরি)
data/orders.json           কনফার্ম অর্ডার (অটো তৈরি)
data/handoffs.json         মানুষের সাহায্য চাওয়া অনুরোধ (অটো তৈরি)
scripts/generate_products.py   প্রোডাক্ট .md থেকে products.json বানানো
scripts/enrich_from_feed.js    হাতে লাইভ সিঙ্ক চালানো
test/                      ইঞ্জিন + ওয়েবসাইট সিঙ্ক পরীক্ষা (npm test)
render.yaml                Render ফ্রি টিয়ার ডিপ্লয়
```

## সীমাবদ্ধতা (v1-এ যা নেই)

- সেশন (অর্ডারের মাঝপথের অবস্থা) মেমরিতে থাকে; সার্ভার রিস্টার্ট হলে
  অসমাপ্ত অর্ডার ফ্লো আবার শুরু করতে হয়।
- স্টক যাচাই করা হয় না — ক্যাটালগে স্ট্যাটাস “চালু” থাকলে বট “স্টকে আছে”
  বলে। বড় অর্ডারে মালিকের যাচাই করা উচিত।
- ছবি শুধু ওয়েবসাইটের ফিডে থাকা ৭টি পণ্যের জন্য আসে; বাকিদের জন্য বট
  ওয়েবসাইটের লিংক দেয় (সব ছবি সেখানেই আছে)। `WEBSITE_DATA_URL` পেলে
  সব পণ্যের ছবিও আসবে।

---

# Fashion BD Shop — Chatbot (English)

One bot for the shop's Facebook Page Messenger and WhatsApp Business
number, replying in Bengali under the owner's own rules (see the Bengali
section above for the full detail). Prices always come from the shop's
own catalog — the bot never invents a price.

> **This bot does not work in personal-profile Marketplace chats.**
> Meta's official automation only covers Facebook **Page** inboxes and
> WhatsApp Business numbers. That is why this bot is built for the Page
> + WhatsApp.

## Quick start

```bash
npm install
cp .env.example .env   # fill in the tokens
npm start              # http://localhost:3000
```

Without tokens the server runs in **dry-run mode**: replies are logged,
nothing is ever sent — safe for testing.

## Test

```bash
npm test
curl http://localhost:3000/
curl "http://localhost:3000/webhook/messenger?hub.mode=subscribe&hub.verify_token=fashion-bd-shop-verify&hub.challenge=hello123"
curl -X POST http://localhost:3000/webhook/messenger -H 'Content-Type: application/json' \
  -d '{"object":"page","entry":[{"messaging":[{"sender":{"id":"TEST123"},"message":{"text":"OLEVS 9931 ঘড়ির দাম কত"}}]}]}'
curl -X POST http://localhost:3000/api/sync
```

## Website connection (summary)

The bot syncs the catalog hourly from the shop's **public Blogger JSON
feed** (`/feeds/posts/default?alt=json`), which lists the 7 original
products with prices, photos and page links. The other 97 products come
from the local `data/products.json` fallback (104 products total) and
keep working if the site is unreachable. The admin backend's data URL
is not publicly visible (it needs an admin login, which this bot never
does), so full live sync for all 97 products needs the owner to provide
a public JSON endpoint — set it as `WEBSITE_DATA_URL` in `.env` and the
bot merges it hourly with no code change. See the Bengali section above
for the exact endpoint format and the full owner checklist for the Meta
developer console (app, Page, tokens, webhooks, 24-hour messaging rule).
