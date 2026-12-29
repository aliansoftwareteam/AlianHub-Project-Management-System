/** A problem the person can fix: printed as one message, without a stack. */
export class CliError extends Error {}

/** A command typed the wrong way: the message is followed by how to get help. */
export class UsageError extends CliError {}
