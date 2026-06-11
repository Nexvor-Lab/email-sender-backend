import puppeteer from 'puppeteer';

const EXCLUDED_DOMAINS = [
  'yelp.com', 'yellowpages.com', 'facebook.com', 'twitter.com', 'linkedin.com', 
  'instagram.com', 'tripadvisor.com', 'foursquare.com', 'mapquest.com', 
  'groupon.com', 'angieslist.com', 'houzz.com', 'wikipedia.org', 'youtube.com', 
  'pinterest.com', 'google.com', 'duckduckgo.com', 'bing.com', 'yahoo.com', 
  'craigslist.org', 'indeed.com', 'glassdoor.com', 'upwork.com', 'fiverr.com'
];

function isBusinessWebsite(url) {
  try {
    const domain = new URL(url).hostname.toLowerCase();
    // Exclude major directories and social networks
    return !EXCLUDED_DOMAINS.some(excluded => domain.includes(excluded));
  } catch (e) {
    return false;
  }
}

function getRealUrl(url) {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname.includes('duckduckgo.com') && parsedUrl.pathname.includes('/l/')) {
      const uddg = parsedUrl.searchParams.get('uddg');
      if (uddg) {
        return decodeURIComponent(uddg);
      }
    }
  } catch (e) {
    // ignore
  }
  return url;
}

function cleanCompanyName(title, url) {
  if (!title) {
    try {
      const hostname = new URL(url).hostname.replace('www.', '');
      const part = hostname.split('.')[0];
      return part.charAt(0).toUpperCase() + part.slice(1);
    } catch (e) {
      return 'Business';
    }
  }

  // Remove common title suffixes
  let name = title.split(/[|\-–—:]/)[0].trim();
  // Remove "Home", "Welcome to" prefix
  name = name.replace(/^Welcome to\s+/i, '');
  name = name.replace(/\bHome\b/i, '').trim();
  
  if (name.length < 3) {
    try {
      const hostname = new URL(url).hostname.replace('www.', '');
      const part = hostname.split('.')[0];
      return part.charAt(0).toUpperCase() + part.slice(1);
    } catch (e) {
      return 'Business';
    }
  }
  return name;
}

function capitalize(s) {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function personalizeTemplate(template, variables) {
  if (!template) return '';
  let result = template;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`{${key}}`, 'g');
    result = result.replace(regex, value || '');
  }
  return result;
}

// Generates high-quality mock leads for Demo Mode
export function generateDemoLeads(focusArea, emailSubjectTemplate, emailBodyTemplate, limit = 5) {
  // Extract niche and location from focus area
  const cleanFocus = focusArea.replace(/in\s+/i, '').trim();
  const parts = cleanFocus.split(/\s+/);
  const niche = parts[0] || 'Business';
  const location = parts.slice(1).join(' ') || 'USA';
  
  const prefixes = [
    'Elite', 'Apex', 'Modern', 'Summit', 'Alpha', 'Prime', 'Nova', 'Quantum', 'Vanguard', 'Omni', 
    'Vertex', 'Dynamic', 'Nexus', 'Stellar', 'Horizon', 'Infinity', 'Matrix', 'Zenith', 'Focus', 'Impact'
  ];
  const suffixes = [
    'Experts', 'Services', 'Co.', '& Partners', 'Solutions', 'Group', 'World', 'Hub', 'Lab', 'Network', 
    'Agency', 'Systems', 'Consulting', 'Studio', 'Ventures', 'Associates', 'Collective', 'Technologies', 'Guild', 'Works'
  ];
  
  const leads = [];
  for (let i = 0; i < limit; i++) {
    const pref = prefixes[i % prefixes.length];
    const suff = suffixes[Math.floor(i / prefixes.length) % suffixes.length];
    
    // Add some location-specific name variation for variety
    let companyName = `${pref} ${capitalize(niche)} ${suff}`;
    if (i % 3 === 2) {
      companyName = `${capitalize(location)} ${pref} ${capitalize(niche)}`;
    }
    
    const domain = companyName.toLowerCase().replace(/[^a-z0-9]/g, '') + '.com';
    const email = `contact@${domain}`;
    const name = `Owner`;
    const website = `https://www.${domain}`;
    
    const personalizedSubject = personalizeTemplate(emailSubjectTemplate, { company_name: companyName, name, website, email, niche: focusArea });
    const personalizedBody = personalizeTemplate(emailBodyTemplate, { company_name: companyName, name, website, email, niche: focusArea });
    
    leads.push({
      id: `demo-${Date.now()}-${i}`,
      companyName: companyName,
      emailAddress: email,
      website: website,
      status: 'Pending',
      personalizedSubject,
      personalizedBody,
      niche: focusArea,
      isDemo: true
    });
  }
  
  return leads;
}

// Main scraping function
export async function scrapeLeads(focusArea, emailSubjectTemplate, emailBodyTemplate, maxLeads = 5, logCallback = () => {}) {
  logCallback(`Starting search crawler for niche: "${focusArea}"...`);
  
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    // Use a realistic user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1280, height: 800 });
    
    // Step 1: Search DuckDuckGo HTML version
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(focusArea)}`;
    logCallback(`Searching DuckDuckGo HTML for "${focusArea}"...`);
    
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    // Check if we are blocked
    const pageTitle = await page.title();
    if (pageTitle.includes('Robot') || pageTitle.includes('Access Denied')) {
      logCallback(`[Warning] DuckDuckGo search was blocked by rate limits or CAPTCHA.`);
      throw new Error('Search blocked by search engine provider');
    }
    
    // Extract search results
    const results = await page.$$eval('.web-result', elements => {
      return elements.map(el => {
        const titleEl = el.querySelector('.result__title a');
        const urlEl = el.querySelector('.result__url');
        
        return {
          title: titleEl ? titleEl.textContent.trim() : '',
          url: titleEl ? titleEl.href : '',
          snippet: el.querySelector('.result__snippet') ? el.querySelector('.result__snippet').textContent.trim() : ''
        };
      });
    });
    
    // Resolve any DuckDuckGo redirect URLs first
    const resolvedResults = results.map(r => ({
      ...r,
      url: getRealUrl(r.url)
    }));
    
    // Filter results to actual business websites
    console.log('Resolved search results:', resolvedResults.map(r => r.url));
    const businessWebsites = resolvedResults.filter(r => r.url && isBusinessWebsite(r.url));
    logCallback(`Found ${results.length} search results. Filtered down to ${businessWebsites.length} potential business websites.`);
    
    // Slice to the requested maximum lead count
    const targetWebsites = businessWebsites.slice(0, maxLeads);
    const discoveredLeads = [];
    
    // Crawl each website for emails
    for (let i = 0; i < targetWebsites.length; i++) {
      const site = targetWebsites[i];
      logCallback(`[${i + 1}/${targetWebsites.length}] Crawling site: ${site.url}...`);
      
      const sitePage = await browser.newPage();
      await sitePage.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
      
      let emailAddress = null;
      let companyName = cleanCompanyName(site.title, site.url);
      
      try {
        // Visit homepage
        await sitePage.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
        
        // Try extracting emails from page source
        emailAddress = await extractEmailFromPage(sitePage);
        
        if (emailAddress) {
          logCallback(`[Success] Found email on homepage: ${emailAddress}`);
        } else {
          // Look for contact pages
          logCallback(`No email on homepage. Searching for Contact/About pages...`);
          const contactPageUrl = await findContactPageUrl(sitePage, site.url);
          
          if (contactPageUrl) {
            logCallback(`Navigating to contact page: ${contactPageUrl}`);
            await sitePage.goto(contactPageUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
            emailAddress = await extractEmailFromPage(sitePage);
            
            if (emailAddress) {
              logCallback(`[Success] Found email on contact page: ${emailAddress}`);
            }
          }
        }
        
        // If still no email found, try search engine query specific to domain
        if (!emailAddress) {
          logCallback(`Email not found on site. Attempting search engine email lookup for ${new URL(site.url).hostname}...`);
          emailAddress = await searchEngineEmailLookup(page, new URL(site.url).hostname);
          if (emailAddress) {
            logCallback(`[Success] Discovered email via lookup: ${emailAddress}`);
          }
        }
        
      } catch (err) {
        logCallback(`[Error] Failed to crawl ${site.url}: ${err.message}`);
      } finally {
        await sitePage.close();
      }
      
      // If we still don't have an email, construct a sensible default or mark it as "Not Found"
      // We will keep the lead in results, so the user can manually check or edit
      const finalEmail = emailAddress || 'contact@' + new URL(site.url).hostname.replace('www.', '');
      const finalStatus = emailAddress ? 'Pending' : 'Pending'; // keeps status same, user can edit
      
      // Personalize templates
      const vars = {
        company_name: companyName,
        name: 'Owner',
        website: site.url,
        email: finalEmail,
        niche: focusArea
      };
      
      const personalizedSubject = personalizeTemplate(emailSubjectTemplate, vars);
      const personalizedBody = personalizeTemplate(emailBodyTemplate, vars);
      
      discoveredLeads.push({
        id: `real-${Date.now()}-${i}`,
        companyName,
        emailAddress: finalEmail,
        emailFound: !!emailAddress,
        website: site.url,
        status: finalStatus,
        personalizedSubject,
        personalizedBody,
        niche: focusArea,
        isDemo: false
      });
    }
    
    logCallback(`Scraper completed. Processed ${discoveredLeads.length} leads.`);
    return discoveredLeads;
    
  } catch (error) {
    logCallback(`[Error] Scraper encountered a critical error: ${error.message}`);
    throw error;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

// Extract emails from currently loaded page HTML
async function extractEmailFromPage(page) {
  // Method 1: Check mailto links
  const mailtoEmails = await page.evaluate(() => {
    const anchors = Array.from(document.querySelectorAll('a[href^="mailto:"]'));
    return anchors
      .map(a => {
        const email = a.getAttribute('href').replace(/^mailto:/i, '').trim().split('?')[0];
        return email;
      })
      .filter(email => {
        // basic regex validation
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      });
  });
  
  if (mailtoEmails.length > 0) {
    return mailtoEmails[0];
  }
  
  // Method 2: Check page text content with regex
  const textEmails = await page.evaluate(() => {
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,8}/g;
    const bodyText = document.body.innerText || '';
    const matches = bodyText.match(emailRegex) || [];
    // Filter out common false positives or image extensions masquerading as email (e.g. logo@2x.png)
    const badEnds = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.css', '.js'];
    return matches.filter(email => !badEnds.some(end => email.toLowerCase().endsWith(end)));
  });
  
  if (textEmails.length > 0) {
    return textEmails[0];
  }
  
  return null;
}

// Find a Contact or About page URL in the current loaded DOM
async function findContactPageUrl(page, baseUrl) {
  return await page.evaluate((baseUrl) => {
    const anchors = Array.from(document.querySelectorAll('a'));
    const contactTerms = ['contact', 'about', 'reach', 'info', 'support', 'help', 'location', 'touch'];
    
    for (const anchor of anchors) {
      const href = anchor.href;
      const text = (anchor.innerText || '').toLowerCase();
      
      // Check if href or link text matches terms
      if (href && (contactTerms.some(term => text.includes(term)) || contactTerms.some(term => href.toLowerCase().includes(term)))) {
        // Exclude social links, maps, tel
        if (href.startsWith('http') && !href.includes('facebook') && !href.includes('twitter') && !href.includes('linkedin') && !href.includes('maps.google')) {
          return href;
        }
      }
    }
    
    // Check common subdirectories as backup
    return null;
  }, baseUrl);
}

// Fallback search engine query for specific domain email
async function searchEngineEmailLookup(searchPage, domain) {
  try {
    const cleanDomain = domain.replace('www.', '');
    const lookupQuery = `"${cleanDomain}" email OR contact`;
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(lookupQuery)}`;
    
    await searchPage.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    
    const emails = await searchPage.evaluate((cleanDomain) => {
      const bodyText = document.body.innerText || '';
      // Look for emails with the specific domain
      const regexStr = `[a-zA-Z0-9._%+-]+@${cleanDomain.replace(/\./g, '\\.')}`;
      const regex = new RegExp(regexStr, 'gi');
      return bodyText.match(regex) || [];
    }, cleanDomain);
    
    if (emails && emails.length > 0) {
      return emails[0].toLowerCase();
    }
    
    // General email regex search in snippets
    const generalEmails = await searchPage.evaluate(() => {
      const bodyText = document.body.innerText || '';
      const regex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,8}/g;
      const matches = bodyText.match(regex) || [];
      const badEnds = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.css', '.js'];
      return matches.filter(email => !badEnds.some(end => email.toLowerCase().endsWith(end)));
    });
    
    if (generalEmails && generalEmails.length > 0) {
      // Return first email that contains parts of domain, or first general email
      const matched = generalEmails.find(email => email.includes(cleanDomain.split('.')[0]));
      return matched || generalEmails[0];
    }
    
    return null;
  } catch (err) {
    return null;
  }
}
