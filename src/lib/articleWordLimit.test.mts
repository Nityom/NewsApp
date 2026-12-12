import assert from 'node:assert/strict';
import test from 'node:test';

import { countArticleWords, limitArticleWords, truncatePlainWords } from './articleWordLimit.ts';

const SAMPLE_MARATHI_NEWS = `विद्यार्थ्यांना उज्ज्वल करिअरची दिशा; जेटकिंगतर्फे करिअर कौन्सेलिंग सत्र!*

देवळी : विद्यार्थ्यांना करिअरच्या संधींची ओळख व्हावी, यासाठी जेटकिंग वर्धा लर्निंग सेंटरतर्फे देवळी येथील सुजन सायन्स ज्युनिअर कॉलेजमध्ये करिअर कौन्सेलिंग सत्र झाले.

सत्राचे मार्गदर्शन संचालिका सौ. रुपाली स्वप्निल नागिने यांनी केले. आजच्या स्पर्धात्मक युगात केवळ पदवी नव्हे, तर कौशल्य, तंत्रज्ञानाचे ज्ञान आणि आत्मविश्वास हीच यशस्वी करिअरची गुरुकिल्ली आहे, असा संदेश त्यांनी दिला.

यावेळी आयटी क्षेत्रातील संधी, हार्डवेअर व नेटवर्किंग, सायबर सिक्युरिटी, क्लाउड कॉम्प्युटिंग, आर्टिफिशियल इंटेलिजन्स (AI) आणि कौशल्याधारित अभ्यासक्रमांबाबत माहिती देण्यात आली. विद्यार्थ्यांनी आवड व क्षमतांची ओळख करून योग्य करिअर निवडावे आणि रोजगारासाठी आजपासूनच सक्षम व्हावे, असे आवाहन केले.

स्वप्न मोठी पाहा, कौशल्ये आत्मसात करा आणि संधींचे रूपांतर यशात करा! हा संदेश देण्यात आला. या उपक्रमामुळे विद्यार्थ्यांना आधुनिक तंत्रज्ञानात करिअर घडविण्याची नवी दिशा मिळाली.

*जेटकिंग वर्धा - आजचे कौशल्य, उद्याचे उज्ज्वल भविष्य! संपर्क : 7821040067 / 9420208716*`;

test('counts Marathi words with matras, halant, and anusvara as whole words', () => {
  assert.equal(countArticleWords('विद्यार्थ्यांना'), 1);
  assert.equal(countArticleWords('कौन्सिलिंग'), 1);
  assert.equal(countArticleWords('आर्टिफिशियल'), 1);
  // 135 whitespace tokens minus 4 standalone punctuation tokens (: - : /) = 131 words
  assert.equal(countArticleWords(SAMPLE_MARATHI_NEWS), 131);
});

test('keeps the full 135-word Marathi news article intact under a 300-word limit', () => {
  const result = limitArticleWords(SAMPLE_MARATHI_NEWS, 300);
  assert.equal(result, SAMPLE_MARATHI_NEWS);
});

test('allows a full 300 Marathi words without early truncation', () => {
  const words300 = Array.from({ length: 300 }, (_, index) =>
    index % 2 === 0 ? 'विद्यार्थ्यांना' : 'करिअरच्या'
  ).join(' ');
  assert.equal(countArticleWords(words300), 300);
  assert.equal(limitArticleWords(words300, 300), words300);

  const words301 = `${words300} संधी`;
  assert.equal(countArticleWords(words301), 301);
  assert.equal(limitArticleWords(words301, 300), words300);
});

test('counts Marathi words containing ZWJ/ZWNJ joiners as single words', () => {
  assert.equal(countArticleWords('दुसर्\u200Dया तुम्\u200Dही र्\u200Cहस्व'), 3);
});

test('ignores formatting markup when counting words and closes open tags on truncation', () => {
  const formatted = '[center][color=#bd3029]**विद्यार्थ्यांना उज्ज्वल** करिअरची दिशा[/color][/center]';
  assert.equal(countArticleWords(formatted), 4);
  assert.equal(
    limitArticleWords(formatted, 2),
    '[center][color=#bd3029]**विद्यार्थ्यांना उज्ज्वल**[/color][/center]'
  );
  assert.equal(
    limitArticleWords('[color=#bd3029]पहिला दुसरा तिसरा[/color]', 2),
    '[color=#bd3029]पहिला दुसरा[/color]'
  );
});

test('truncatePlainWords preserves up to maxWords whole Marathi words', () => {
  assert.equal(truncatePlainWords(SAMPLE_MARATHI_NEWS, 300), SAMPLE_MARATHI_NEWS);
  assert.equal(
    truncatePlainWords('विद्यार्थ्यांना उज्ज्वल करिअरची दिशा', 2),
    'विद्यार्थ्यांना उज्ज्वल…'
  );
});
