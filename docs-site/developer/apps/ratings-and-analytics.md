# Ratings and analytics

See how people rate your app, answer their reviews, and find out how often it is installed, used and failing.

Sign in at `https://account.alianhub.com`, open **Developer › Apps** and choose the app. **Reviews** and **Analytics** are there.

## Ratings

People rate an app on its page in the Marketplace, under **Reviews**: 1 to 5 stars, and a text of up to 2,000 characters if they like.

- Only someone whose company has the app installed can rate it. Each person has one review, and can change or delete it.
- A review names the version that was rated.
- You see the stars, the text and the version. You do not see who wrote it: AlianHub never sends the Marketplace a name, a company or an email address. People in the same company see the name.
- Choose **Reply** to answer a review, in up to 1,000 characters. Each review has one answer, which everyone sees below it, and you can change it later with **Edit reply**.
- The Marketplace can hide a review.

**Highest rated** does not simply sort by the average. A few ratings count less than many, so an app with one 5-star rating does not come before one with fifty that average 4.8.

## Analytics

You can look at the last 7, 30 or 90 days.

| On the page | What it means |
|---|---|
| **Active installs** | The companies that have the app switched on |
| **Installs** | How often a company installed it |
| **Uninstalls** | How often a company removed it. The percentage compares this with the uninstalls and the active installs together |
| **Webhooks delivered** | The events your server took, and below it how many were given up. An event counts once, however often it was tried |
| **API calls** | The [calls](./data) your app made, and below it how many were refused or failed |
| **Versions in use** | How many active installs run which version. A server with several companies counts them all under the version most of them use |
| **Most common errors** | The errors your app reported most |

A day ends at midnight UTC, and servers send its counts after that. So today is not there yet, and yesterday can still go up.

The numbers come from servers that take part. The owner of a server can switch the counts off, or switch the Marketplace off altogether, and then nothing from that server is included. Apps that an owner put on [their own server only](./submitting#put-an-app-on-one-server-only) are never counted.

## Errors

An error is counted when your app reports it: with `app.reportError(error)`, or by itself with `createApp({ reportErrors: true })`. See [Report errors](./app-page#report-errors).

- AlianHub keeps the first 300 characters of the message, with `source` in brackets at the end.
- It takes out email addresses, long ids and the part of an address after `?`. It cannot know that a word is a name, so keep names and the text of tasks out of your messages.
- The same text is one row. Put what changes from case to case in the console and not in the message, or your list fills with rows that are the same error.
- Each server sends the 10 most frequent errors of an app for each day.

```js
try {
    await save(note);
} catch (error) {
    app.reportError(error, { source: 'save' });
}
```

## What is not counted

Nothing says who used the app, in which company, or on which project or task. What the numbers contain, and how the owner of a server switches them off, is in [The Marketplace](/admin/security#the-marketplace).

## Related

- [Submitting and review](./submitting)
- [The app page and its messages](./app-page)
