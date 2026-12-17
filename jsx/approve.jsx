// Standard Illustrator confirmation. Never create a custom window in a chat session.
Guide.ask = function (title, summary) {
  return confirm(title + "\n\n" + summary, true) === true;
};
