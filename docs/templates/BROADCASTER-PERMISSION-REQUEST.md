# Broadcaster permission request templates (Package 3B, decision D6)

**Status: templates only. Nothing has been sent.** The owner decides each recipient, fills in the placeholders and sends from their own account. Do not attach code, internal documents or device identifiers.

Placeholders: `[OWNER NAME]`, `[CONTACT EMAIL]`, `[COUNTRY]`, `[DATE]`. Fill them only when sending.

What the request asks for, in every version:
- written permission to show the broadcaster's **public live stream** (and, where offered, on-demand programmes) inside LORI TV, a **personal, non-commercial** Samsung TV application used in one household;
- the exact stream address or official feed to use, and any conditions (attribution, logo use, territory, time limit);
- confirmation that LORI may keep the stream inside a signed TV package that lists that address in its network permissions.

What LORI commits to, in every version:
- play only the official stream the broadcaster names, unchanged, with no ad removal, no recording, no re-distribution and no access-control or geo-restriction bypass;
- show the broadcaster's name and logo as the broadcaster asks, and remove the stream at once on request;
- no payment is offered or expected (decision D4: no paid licensing at this stage).

Where to send (check each address on the broadcaster's own site before sending; addresses change):
- **RTSH:** the contact or legal page on rtsh.al.
- **DW:** the distribution or partner contact page on dw.com.
- **France 24:** the distribution contact for France Médias Monde on france24.com or francemediasmonde.com.

---

## Template A: English (DW, France 24, general)

Subject: Permission request: [BROADCASTER] live stream in a personal TV application

Dear [BROADCASTER] team,

My name is [OWNER NAME]. I am building LORI TV, a personal, non-commercial application for my own Samsung Smart TV in [COUNTRY]. It is not sold, advertised or distributed to the public.

I would like to include [BROADCASTER]'s official public live stream in the application's channel list, and I am asking for your written permission to do so.

Specifically:
1. May LORI TV play your official live stream inside the application?
2. Which stream address or official feed should it use?
3. Are there conditions on attribution, logo use, territory or duration?

The application would play only the stream you name, unchanged. It would not remove advertising, record, re-distribute or bypass any access or territorial restriction. I would display your name and logo as you require and remove the stream immediately on request.

No payment is involved; this is a private, household use only.

Thank you for your time. I look forward to your answer.

Kind regards,
[OWNER NAME]
[CONTACT EMAIL]
[DATE]

---

## Template B: Shqip (RTSH)

Subjekti: Kërkesë për autorizim për RTSH TANI në aplikacionin personal LORI TV

I nderuar ekip i RTSH,

Quhem [OWNER NAME]. Po ndërtoj LORI TV, një aplikacion personal dhe jo-tregtar për televizorin tim Samsung Smart TV në [COUNTRY]. Aplikacioni nuk shitet, nuk reklamohet dhe nuk shpërndahet publikisht.

Ju kërkoj leje me shkrim për kanalet e RTSH TANI që mund të shfaqen në LORI TV për Samsung Tizen. Nëse lejohet vetëm hapja e aplikacionit zyrtar RTSH TANI, ju lutem konfirmoni identifikuesin zyrtar dhe mënyrën e mbështetur të hapjes.

Konkretisht:
1. A mund ta luajë LORI TV transmetimin tuaj zyrtar live brenda aplikacionit?
2. Cilën adresë transmetimi ose burim zyrtar duhet të përdorë?
3. Për cilat kanale dhe në cilat vende vlen leja?
4. A mund të përdorë aplikacioni edhe guidën tuaj të programeve?
5. A ka kushte për përmendjen e burimit, përdorimin e logos ose kohëzgjatjen?
6. Nëse lejohet riprodhimi direkt, a ofroni dokumentacion për HLS/DASH, hostet HTTPS të manifestit dhe segmenteve, kodekët, autentikimin, rinovimin e sesionit dhe DRM për Samsung AVPlay?
7. Si njoftohen kufizimet për evente sportive, ndërprerja e autorizimit dhe ndryshimet e programacionit? Cilat janë zona kohore, identifikuesit EPG, intervalet e rifreskimit dhe kufijtë e ruajtjes lokale?

Aplikacioni do të luajë vetëm transmetimin që ju caktoni, të pandryshuar. Nuk do të heqë reklamat, nuk do të regjistrojë, nuk do të rishpërndajë dhe nuk do të anashkalojë asnjë kufizim aksesi ose territori. Do ta shfaq emrin dhe logon tuaj siç kërkoni dhe do ta heq transmetimin menjëherë me kërkesën tuaj.

Nuk përfshihet asnjë pagesë; përdorimi është vetëm privat, brenda familjes.

Ju faleminderit për kohën. Pres përgjigjen tuaj.

Me respekt,
[OWNER NAME]
[CONTACT EMAIL]
[DATE]

---

## Template C: Français (France 24)

Objet : Demande d'autorisation : flux en direct de France 24 dans une application TV personnelle

Madame, Monsieur,

Je m'appelle [OWNER NAME]. Je développe LORI TV, une application personnelle et non commerciale pour mon téléviseur Samsung Smart TV, en [COUNTRY]. Elle n'est ni vendue, ni promue, ni distribuée au public.

Je souhaite inclure le flux public officiel en direct de France 24 dans la liste des chaînes de l'application, et je vous demande votre autorisation écrite.

Plus précisément :
1. LORI TV peut-elle lire votre flux officiel en direct dans l'application ?
2. Quelle adresse de flux ou quel flux officiel doit-elle utiliser ?
3. Existe-t-il des conditions de mention, d'usage du logo, de territoire ou de durée ?

L'application lirait uniquement le flux que vous indiquez, sans modification : ni suppression de la publicité, ni enregistrement, ni rediffusion, ni contournement de restrictions d'accès ou territoriales. J'afficherais votre nom et votre logo selon vos indications et retirerais le flux immédiatement sur demande.

Aucun paiement n'est en jeu ; l'usage est strictement privé et familial.

Je vous remercie de votre attention et reste dans l'attente de votre réponse.

Cordialement,
[OWNER NAME]
[CONTACT EMAIL]
[DATE]

---

## After an answer arrives

1. Save the written answer outside the repository and record in LORI Manager → Providers: basis `written-permission`, `basisRef` = sender, date and reference, the exact origins named in the answer, content type `live`.
2. The provider stays **disabled** until the owner activates it, and runs on the TV only after a signed build lists its origins (package 4 update path).
3. Any condition in the answer (attribution text, territory, expiry) goes into the provider's notes and the acceptance checklist before activation.
