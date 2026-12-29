# Submitting and review

Send the manifest of your app to the Marketplace. Automated checks run, a person reviews it, and then AlianHub servers can offer the app.

## 1. Become a developer

1. Sign in at `https://account.alianhub.com`, or make an account there, and confirm your email address.
2. Open **Developer** and fill in your profile: **Developer name**, **Website** and **Support email**.
3. Agree to the developer terms and choose **Create developer profile**.

People see the name and the website next to your apps. The support email is for the AlianHub team only. All of this, and the steps below, need an owner or admin of the account.

## 2. Host the app

The checks open your pages, `webhookUrl` and each `dataUrl`, and later every AlianHub that has the app does too. Before you submit, make sure that:

- each address works over https, from anywhere on the internet;
- a page answers without a sign-in;
- a page lets other sites show it in a frame. See [What the frame allows](./app-page#what-the-frame-allows);
- `webhookUrl` and each `dataUrl` answer. An answer such as 401 or 405 is fine, because the check carries no signature.

Then write the real addresses in `manifest.json`. `alianhub-plugin submit` refuses to send an example one.

## 3. Make a developer key

The command line needs a key. In your account, open **Developer › Keys**, name the key after the place where you will use it, and choose **Create key**. It starts with `ahd_` and is shown once, so copy it and set it for your terminal:

::: code-group

```bash [macOS and Linux]
export ALIANHUB_DEVELOPER_KEY="your key"
```

```powershell [Windows]
$env:ALIANHUB_DEVELOPER_KEY = "your key"
```

:::

An account has up to 10 working keys. Give each computer or build server its own, and choose **Revoke** for one that may have leaked. A key stops working when the person who made it leaves the account or is no longer an owner or admin.

## 4. Submit

```bash
npm run validate
npm run submit
```

`submit` prints the id of the submission.

You can also do this on the website, without a key: open **Developer › Apps**, choose **New app**, fill in the basics or choose **Upload manifest.json**, and then **Send for review**. **Save draft** keeps it for later.

- The release notes are the `changelog` entry of this version, unless you give others with `--notes`.
- `--review-notes` is for the reviewer only. Say there how to try the app and why it needs each permission. Do not put a password in it.
- An id belongs to the first account that submits it, for good.
- One version of an app waits at a time. To send another one, open the first on the website and choose **Withdraw**.

## 5. Follow it

```bash
npx alianhub-plugin status <id>
```

| Command line | Website | Meaning |
|---|---|---|
| draft | **Draft** | Saved on the website and not sent yet |
| submitted | **Sent** | The checks are running. This takes up to about two minutes |
| in review | **In review** | The checks are done, and it waits for a reviewer |
| published | **Published** | It is in the Marketplace |
| rejected | **Changes needed** | It was not accepted. The reason is there; change the app and send it again |
| withdrawn | **Withdrawn** | You took it back. You can send it again |

The owner and the admins of your account get an email when an app is published or rejected.

## What the checks look at

| Check | What it looks at |
|---|---|
| `manifest` | Every rule of [the manifest](./manifest). A problem refuses the submission at once, with a list |
| `permissions` | Access a reviewer should think about: a permission that ends in `:write`, `users:read`, a webhook next to permissions to read, and permissions the live version does not have. It only warns |
| `reachable` | Opens each page, `webhookUrl` and `dataUrl`. It fails when one does not answer, or when a page answers with an error or cannot be shown in a frame. It warns when only certain sites may show the page, and when `webhookUrl` or a `dataUrl` answers with a 5xx status |
| `code` | Reads each page and up to 20 of its own scripts, the first 1 MB of each. It fails for a script that is loaded over http and for a database address with a password in it. It warns for `eval`, `new Function`, `setTimeout` and `setInterval` with text, `document.write`, any other database address, and scripts from other sites, which it does not read |

A warning does not stop your app: the reviewer sees it and decides. A failed check does not reject it by itself either, but expect a rejection, so repair it before you submit.

## The review

A person at AlianHub looks at the manifest, at what changed since the live version, and at what the checks found. They approve it, or reject it with a reason. Nobody can approve an app they submitted.

## After it is published

AlianHub servers read the list of the Marketplace every 6 hours, so it can take that long until they all offer the app. A company that has it already sees **Update available**, and an owner or admin decides when to update.

- **You change the page.** That needs no review, and everyone has it as soon as it is on your host. The checks can be run on it again at any time.
- **You change the manifest.** That is a new version. Raise `version`, add a `changelog` entry and submit again. The live version stays until the new one is approved.

## When an app is stopped

The Marketplace can stop an app everywhere, for example when it harms people. Each server follows at its next look at the list, up to 6 hours later. From then on:

- its page, task tab and widgets are gone, its calls are refused, and it gets no webhooks;
- people read that the app was stopped, and why;
- nobody can install or rate it.

The owner and the admins of your account get an email with the reason. To bring the app back, submit a repaired version and open a support ticket in your account. Once the version is approved, the AlianHub team lifts the stop.

## Put an app on one server only

An app for your own company does not have to be in the Marketplace. The owner of an AlianHub server can put it on that server alone, without a review. It is also a good way to try an app on a real AlianHub first.

```bash
curl -X POST "https://alianhub.example.com/api/v2/registry/plugins" \
  -H "Authorization: Bearer <your personal access token>" \
  -H "companyid: <the id of your company>" \
  -H "adminkey: <your INSTANCE_ADMIN_KEY>" \
  -H "Content-Type: application/json" \
  --data @manifest.json
```

It needs all three headers:

- `Authorization` holds a [personal access token](/api/authentication) with the scope `write`, not limited to some projects.
- `companyid` names the company the token belongs to.
- `adminkey` holds the `INSTANCE_ADMIN_KEY` of the server, which its owner sets. See [Security](/admin/security).

Every company on the server can install the app then. Send a manifest with a higher `version` to update it. The server never tells the Marketplace about such an app.

## Limits

An account can make 60 calls a minute and 20 submissions an hour.

## Related

- [The alianhub-plugin command](./command)
- [Ratings and analytics](./ratings-and-analytics)
- [The manifest](./manifest)
