import https from 'https';

const token = process.env.PAT_1 || process.env.GITHUB_TOKEN;
const username = process.env.GITHUB_REPOSITORY_OWNER || 'chamika-u';

function graphqlRequest(query, variables) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ query, variables });
    const req = https.request(
      {
        hostname: 'api.github.com',
        path: '/graphql',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'chamika-u-contribution-graph',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      res => {
        let data = '';
        res.on('data', chunk => (data += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error(`GitHub returned invalid JSON: ${data}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function getCalendar() {
  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }`;
  const result = await graphqlRequest(query, { login: username });
  if (result.errors) throw new Error(JSON.stringify(result.errors));
  const calendar = result.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar) throw new Error(`No contribution calendar found for ${username}`);
  return calendar;
}

function renderSVG(calendar) {
  const cellSize = 11;
  const gap = 3;
  const step = cellSize + gap;
  const left = 36;
  const top = 27;
  const width = left + calendar.weeks.length * step + 12;
  const height = top + 7 * step + 28;
  const colors = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];
  const cells = [];
  const months = [];
  let previousMonth = '';

  calendar.weeks.forEach((week, weekIndex) => {
    const firstDay = week.contributionDays[0];
    const month = firstDay.date.slice(0, 7);
    if (month !== previousMonth) {
      months.push(
        `<text x="${left + weekIndex * step}" y="17" class="label">${new Date(`${firstDay.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`
      );
      previousMonth = month;
    }

    week.contributionDays.forEach((day, dayIndex) => {
      const level =
        day.contributionCount === 0
          ? 0
          : day.contributionCount < 3
            ? 1
            : day.contributionCount < 6
              ? 2
              : day.contributionCount < 10
                ? 3
                : 4;
      cells.push(
        `<rect x="${left + weekIndex * step}" y="${top + dayIndex * step}" width="${cellSize}" height="${cellSize}" rx="2" fill="${colors[level]}"><title>${day.contributionCount} contribution${day.contributionCount === 1 ? '' : 's'} on ${day.date}</title></rect>`
      );
    });
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub contribution graph for ${username}">
  <title>GitHub Contributions</title>
  <desc>${calendar.totalContributions} contributions in the last year</desc>
  <style>
    .label { font: 11px 'Segoe UI', Ubuntu, sans-serif; fill: #8b949e; }
    .summary { font: 12px 'Segoe UI', Ubuntu, sans-serif; fill: #c9d1d9; }
  </style>
  <rect width="100%" height="100%" rx="6" fill="#0d1117"/>
  ${months.join('\n  ')}
  ${cells.join('\n  ')}
  <text x="${left}" y="${height - 7}" class="summary">${calendar.totalContributions} contributions in the last year</text>
  <text x="${width - 166}" y="${height - 7}" class="label">Less</text>
  ${colors.map((color, index) => `<rect x="${width - 132 + index * 16}" y="${height - 18}" width="${cellSize}" height="${cellSize}" rx="2" fill="${color}"/>`).join('\n  ')}
  <text x="${width - 40}" y="${height - 7}" class="label">More</text>
</svg>`;
}

async function main() {
  if (!token) throw new Error('PAT_1 or GITHUB_TOKEN is required');
  const calendar = await getCalendar();
  process.stdout.write(`${renderSVG(calendar)}\n`);
}

main().catch(error => {
  console.error('Error generating contribution graph:', error.message);
  process.exit(1);
});
