"""Local presentation copy of an already verified custody report."""
import os
import sys
import json
from pathlib import Path
from datetime import datetime, timezone
from io import BytesIO
from html import escape

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '.pdf-packages'))
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether

data=json.load(sys.stdin.buffer)
meta=data['meta']
events=data['events']
width,height=A4
fontdir=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
for name, win, linux in [('Regular','arial.ttf','DejaVuSans.ttf'),('Bold','arialbd.ttf','DejaVuSans-Bold.ttf')]:
    path=fontdir/win
    if not path.exists():
        path=Path('/usr/share/fonts/truetype/dejavu')/linux
    pdfmetrics.registerFont(TTFont(name,str(path)))
ink='#102B3B'
accent='#06796D'
muted='#506576'
line='#DDE6E9'
light='#ECF7F5'
def p(text,size=10,color=ink,bold=False):
    return Paragraph(escape(str(text)),ParagraphStyle('q',fontName='Bold' if bold else 'Regular',
        fontSize=size,leading=size*1.34,textColor=colors.HexColor(color),splitLongWords=True))
def draw(c,doc):
    c.setFillColor(colors.HexColor(ink))
    c.rect(0,height-64,width,64,stroke=0,fill=1)
    c.setFillColor(colors.white)
    c.setFont('Bold',16)
    c.drawString(40,height-39,'QuantumVault')
    c.setFont('Regular',9)
    c.drawRightString(width-40,height-37,'DIGITAL FORENSICS     /     RESEARCH COPY')
    c.setStrokeColor(colors.HexColor(line))
    c.line(40,49,width-40,49)
    c.setFillColor(colors.HexColor(muted))
    c.drawString(40,31,'Exhibit   '+meta['id'])
    c.drawRightString(width-40,31,'Page  '+str(doc.page))
def rows(values):
    t=Table([[p(k,9,muted,True),p(v,9)] for k,v in values],colWidths=[122,378])
    t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,-1),0.5,colors.HexColor(line)),
        ('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8)]))
    return t
def stats(values):
    t=Table([[[p(label,8,accent,True),Spacer(1,4),p(value,16,ink,True)] for label,value in values]],colWidths=[167,167,166])
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),colors.HexColor(light)),('LEFTPADDING',(0,0),(-1,-1),12),
      ('TOPPADDING',(0,0),(-1,-1),12),('BOTTOMPADDING',(0,0),(-1,-1),12)]))
    return t
sp=lambda n:Spacer(1,n)
def title(a,b):
    return [p(a,9,accent,True),sp(6),p(b,24,ink,True),sp(14)]
buf=BytesIO()
doc=SimpleDocTemplate(buf,pagesize=A4,topMargin=84,bottomMargin=64,leftMargin=40,rightMargin=40,
                      title='QuantumVault custody report',author='QuantumVault')
story=title('01    /    EXHIBIT SUMMARY','Digital evidence report')
story+=[p('Generated '+datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')+'   |   '+data['viewer']+'   |   '+data['role'],9,muted),sp(16),
    stats([('CUSTODY EVENTS',len(events)),('CHECKPOINTS',sum('seal' in e for e in events)),('TIMESTAMPS',len(data['verified']))]),sp(14),
    rows([('File',meta['filename']),('Case ID',meta['caseId']),('Content size',f"{meta['size']:,} bytes"),('Custodian',events[-1]['body']['owner']),
          ('File SHA-256',meta['sha256']),('Encrypted blob SHA-256',data['blobHash']),('Latest signed event',data['head'])]),sp(18),
    p('Verification scope',14,ink,True),sp(6),
    p('The service verified the signed history, envelope digest and encrypted blob digest. '+
      ('This read-only review did not decrypt the original file.' if data['role'] in ('auditor','administrator') else 'The service also authenticated the decrypted file and checked its SHA-256 digest.')),
    sp(10),p('ML-KEM-768 protects the file key. ML-DSA-65 signs events. SLH-DSA-SHA2-192f countersigns checkpoints.',9,muted),sp(10)]
if not data['verified']:
    story.append(p('No RFC 3161 receipt attached. All event times come from the workstation clock.',10,accent,True))
for stamp in data['verified']:
    story.append(KeepTogether([p('Local clock simulation' if stamp['mode']=='lab' else 'Verified against configured TSA trust bundle',10,accent,True),
        p(stamp['at']+'   |   Event digest '+stamp['head'],9),sp(6)]))
story+=[sp(14),p('This PDF is a presentation copy. Verify signatures and timestamps using the JSON report and independent trust anchors. Use only with simulated evidence.',9,muted),
        PageBreak()]+title('02    /    SIGNED ACTIVITY','Chain of custody')
story += [p('Events appear in signing order. Workstation timestamps are in UTC.',10,muted),sp(16)]
names={'intake':'Evidence registered','verify':'Integrity verified','download':'Download authorized',
       'transfer':'Custody transferred','checkpoint':'Checkpoint countersigned','rotate':'Custodian keys rotated','grant':'Access authorized','withdraw':'Access withdrawn','access':'Delegated file access'}
for event in events:
    b=event['body']
    entry=[p(f"{b['sequence']:03d}   /   {names[b['action']]}",12,accent,True),sp(4),
      p(b['at']+'   |   Signed by '+b['actor']+'   |   Custodian '+b['owner'],9)]
    if b.get('badge'):
        entry.append(p('Badge '+b['badge'],9,muted))
    if b.get('access'):
        entry.append(p('Recipient '+b['access']['name']+' / '+b['access']['badge'],9,muted))
    if b['note']:
        entry.extend([sp(4),p(b['note'])])
    entry+=[sp(5),p('Signer fingerprint   '+b['signer'],8,muted),sp(15)]
    story.append(KeepTogether(entry))
doc.build(story,onFirstPage=draw,onLaterPages=draw)
sys.stdout.buffer.write(buf.getvalue())
