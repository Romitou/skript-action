const core = require('@actions/core');
const chalk = require('chalk');

/**
 * @param {string} stepName Name of the step
 */
function stepStart(stepName) {
  core.info(`\n${chalk.gray('==>')} ${chalk.whiteBright(stepName)}`);
}

/**
 * @param {string} stepName Name of the step
 * @param {string} [description] Description of the step
 */
function stepComplete(stepName, description) {
  core.info(`${chalk.greenBright(' ✔ ')} ${chalk.blue(stepName)}${description ? ` ${chalk.gray(description)}` : ''}`);
}

/**
 * Prints the error and marks the workflow step as failed.
 * @param {string} error Error of the step
 */
function stepError(error) {
  core.info(`${chalk.redBright(' ❌ ')} ${chalk.red(error)}`);
  core.setFailed(error);
}

module.exports = {
  stepStart,
  stepComplete,
  stepError,
};
