// Run a KYB check on a new customer and decide what happens next.
//
//   node examples/onboarding-check.js CO "Ball Corporation"
//
// Costs 5 or 8 credits, depending on the state. Use the state of formation.
import { SOSfinder } from 'sosfinder'

const [state, name] = process.argv.slice(2)
const report = await new SOSfinder().verifyBusiness(name, state)

for (const task of report.tasks) console.log(`${task.status.padEnd(8)} ${task.message}`)

// The summary is a suggestion. Send anything but "clear" to a person.
if (report.summary.status === 'clear') {
  console.log('\nNothing to review.')
} else {
  console.log(`\nSend to a reviewer (${report.summary.status}):`)
  for (const reason of report.summary.reasons) console.log(`- ${reason}`)
}
