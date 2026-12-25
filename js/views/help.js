// Help: who to call, and when this app is the wrong tool. Nothing here is saved.

import { html, subHead } from '../ui.js';
import { icon } from '../icons.js';

const ext = (href, label) => html`<a class="link" href="${href}" target="_blank" rel="noopener noreferrer">${label} ${icon('external')}</a>`;
const act = (href, label, ic = 'message') => html`<a class="btn quiet small" href="${href}">${icon(ic)} ${label}</a>`;

export default function help() {
  const body = html`
    <div class="scroll">
      ${subHead({ title: 'Help', back: '/today' })}
      <p class="sub" style="margin:0 2px 16px">
        Decode is a practice tool. It isn't therapy, legal advice or a promise of results. For some situations it is the wrong tool, and the right one is free.
      </p>

      <div class="card help-card" id="help-fear">
        <div class="h-s">If someone in your life scares you</div>
        <p class="sub mt-s">
          The lines in this app assume the other person will accept a no. If saying no to someone feels dangerous, don't practice on them. Talk to people who do this every day.
        </p>
        <p class="sub mt-s"><strong>National Domestic Violence Hotline.</strong> Free and confidential, day or night.</p>
        <div class="chips mt-s">
          ${act('tel:18007997233', 'Call 1-800-799-7233', 'sos')}
          ${act('sms:88788?&body=START', 'Text START to 88788')}
        </div>
        <p class="mt-s">${ext('https://www.thehotline.org/', 'thehotline.org')} · ${ext('https://www.thehotline.org/plan-for-safety/', 'Make a safety plan')}</p>
        <p class="cap mt-m">
          Signs worth a call: you're afraid of how someone will react, your phone or location is watched, someone controls your money or who you see, there are threats
          (including threats to hurt themselves if you leave), pressure for sex, or any violence.
        </p>
        <p class="cap mt-s">If someone might look at this phone, use a different device. If you're in danger now, call 911.</p>
        <div class="chips mt-s">${act('tel:911', 'Call 911', 'sos')}</div>
      </div>

      <div class="card help-card mt-m" id="help-988">
        <div class="h-s">If you're thinking about hurting yourself</div>
        <p class="sub mt-s">Call or text 988, the Suicide and Crisis Lifeline. It's free, day or night.</p>
        <div class="chips mt-s">
          ${act('tel:988', 'Call 988', 'sos')}
          ${act('sms:988', 'Text 988')}
        </div>
        <p class="mt-s">${ext('https://988lifeline.org/get-help/', '988lifeline.org')}</p>
      </div>

      <div class="card help-card mt-m" id="help-anxiety">
        <div class="h-s">If fear of being judged has kept you from work, school or people for months</div>
        <p class="sub mt-s">
          That is common, and it is treatable. Therapy, especially cognitive behavioral therapy, works better than any app, this one included. A doctor or a licensed therapist
          is the place to start.
        </p>
        <p class="sub mt-s">The same goes if you drink or use something to get through social situations, or if your mood has been low most days for two weeks.</p>
        <p class="mt-s">
          ${ext('https://www.nimh.nih.gov/health/publications/social-anxiety-disorder-more-than-just-shyness', 'NIMH: social anxiety, and how to find help')}
        </p>
        <p class="cap mt-s">Free self-help workbooks are listed in the Library under Resources. They work alongside this app, not instead of treatment.</p>
      </div>

      <div class="card help-card mt-m" id="help-fraud">
        <div class="h-s">If you've lost money or shared account details</div>
        <p class="sub mt-s">
          Call your bank or card company first, using the number on the card. Then report it. Being fooled isn't a character flaw. These things are built by professionals.
        </p>
        <p class="mt-s">${ext('https://reportfraud.ftc.gov/', 'ReportFraud.ftc.gov')} · ${ext('https://consumer.ftc.gov/articles/how-avoid-scam', 'FTC: how to avoid a scam')}</p>
      </div>

      <div class="card help-card mt-m" id="help-work">
        <div class="h-s">If it's harassment or threats at work</div>
        <p class="sub mt-s">
          That is beyond a conversation skill. Keep dated notes somewhere safe that isn't a work device, and talk to HR, an employment lawyer or the EEOC.
        </p>
        <p class="mt-s">${ext('https://www.eeoc.gov/', 'eeoc.gov')}</p>
      </div>

      <p class="cap mt-l" style="padding:0 2px">
        The phone numbers on this page are for the United States. The app doesn't record that you opened this page, and nothing on it is saved or sent.
      </p>
      <div class="grid2 mt-m">
        <button class="btn ghost" data-go="/library/resources">Resources</button>
        <button class="btn ghost" data-go="/settings">Privacy and backup</button>
      </div>
    </div>
  `;
  return { body };
}
