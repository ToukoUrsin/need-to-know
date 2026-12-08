import { Evidence } from '../ui/Evidence'

export function EvidencePage() {
  return (
    <section class="wrap sect" style={{ borderTop: 0 }}>
      <div class="cols">
        <div>
          <h2>How well it works, measured on public photos</h2>
          <p>We took photos from Wikimedia Commons of plant species that iNaturalist hides, where the file or page gives the place it was taken. A photo "leads to the spot" when its title, description or file carries a place smaller than the 0.2° square: coordinates, or a name a stranger can look up.</p>
          <p>As posted, most of them do. Removing the GPS, which camera apps and photo sites already offer, fixes the file but not the words. With the caption flagged and rewritten, none of the development photos lead to the spot.</p>
          <p class="fine">Numbers for photos the rules were never tuned on are added here with a 95% confidence interval when that test is complete.</p>
        </div>
        <Evidence />
      </div>
    </section>
  )
}
