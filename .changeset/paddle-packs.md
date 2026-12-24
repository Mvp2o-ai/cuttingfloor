---
"cuttingfloor": minor
---

Credit packs can be paid through Paddle, a second checkout with PayPal, UPI, Pix, Alipay and other local methods (Paddle sells as merchant of record): each pack on the account page gets "More ways to pay" beside the Stripe buy, once the site has Paddle's keys. The site makes a Paddle transaction for the pack at its USD price and opens Paddle's checkout on /account/pay. The server credits a transaction once (ledger entry `paddle:<transaction id>`), after reading it from Paddle: paid, for exactly the pack's price in USD before tax, for that account. It does this whether the return from checkout or Paddle's webhook (`POST /paddle/webhook`, `transaction.completed`, signed with the notification secret) comes first. An approved refund (`adjustment.created` or `adjustment.updated`) takes back its share (`paddle-refund:<adjustment id>`). The admin API (1.14.0): ledger entries carry `paddle_transaction`, and an account's purchases include Paddle's.
