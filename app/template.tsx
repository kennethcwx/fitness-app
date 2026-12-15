// Screens switch instantly, like a native tab bar. (A fade here played on
// every tab change, dozens of times a day; Emil's review: frequent actions
// get no animation.)
export default function Template({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
