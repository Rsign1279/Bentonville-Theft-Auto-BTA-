export interface StreetJobCard {
  id: string
  name: string
  category: 'retrieval' | 'bike' | 'getaway' | 'pursuit' | 'collectibles' | 'race' | 'odd-job'
  description: string
  payout: number
  value?: number
  status: 'available' | 'active' | 'completed'
  progress?: string
  location: { x: number; z: number }
}

export const streetJobStatus = {
  available: 'Available',
  active: 'In progress',
  completed: 'Completed',
} as const

export const streetJobCategory = {
  retrieval: 'Car theft contract',
  bike: 'Bike run',
  getaway: 'Getaway driving',
  pursuit: 'Escape challenge',
  collectibles: 'Collectibles',
  race: 'Time trial',
  'odd-job': 'Odd job',
} as const

const jobDollars = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
})

export function streetJobPayout(job: StreetJobCard) {
  return `${job.status === 'completed' ? 'Earned' : 'Payout'} ${jobDollars.format(job.payout)}`
}

export function streetJobValue(job: StreetJobCard) {
  return job.value === undefined ? '' : `Vehicle value ${jobDollars.format(job.value)}`
}
