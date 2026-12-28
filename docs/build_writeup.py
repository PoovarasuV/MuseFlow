from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.colors import HexColor

out = '/mnt/data/museflow/PRODUCT_WRITEUP.pdf'
W,H=A4
navy=HexColor('#111322'); purple=HexColor('#7459D9'); muted=HexColor('#62677C'); line=HexColor('#E5E7EF'); pale=HexColor('#F4F1FF'); green=HexColor('#DFF5E9')
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='KickerX', parent=styles['Normal'], fontName='Helvetica-Bold', fontSize=7.2, leading=9, textColor=purple, spaceAfter=4, tracking=1.1))
styles.add(ParagraphStyle(name='TitleX', parent=styles['Title'], fontName='Helvetica-Bold', fontSize=25, leading=28, textColor=navy, alignment=TA_LEFT, spaceAfter=4))
styles.add(ParagraphStyle(name='SubX', parent=styles['Normal'], fontName='Helvetica', fontSize=9, leading=13, textColor=muted, spaceAfter=8))
styles.add(ParagraphStyle(name='HeadX', parent=styles['Heading2'], fontName='Helvetica-Bold', fontSize=10, leading=12, textColor=navy, spaceBefore=6, spaceAfter=4))
styles.add(ParagraphStyle(name='BodyX', parent=styles['BodyText'], fontName='Helvetica', fontSize=7.7, leading=10.2, textColor=HexColor('#303447'), spaceAfter=2))
styles.add(ParagraphStyle(name='SmallX', parent=styles['BodyText'], fontName='Helvetica', fontSize=7.1, leading=9.1, textColor=HexColor('#303447'), spaceAfter=1))
styles.add(ParagraphStyle(name='WhiteX', parent=styles['BodyText'], fontName='Helvetica-Bold', fontSize=8, leading=10, textColor=colors.white))
styles.add(ParagraphStyle(name='CellHeadX', parent=styles['BodyText'], fontName='Helvetica-Bold', fontSize=7.2, leading=9, textColor=navy))

doc=SimpleDocTemplate(out,pagesize=A4,rightMargin=16*mm,leftMargin=16*mm,topMargin=13*mm,bottomMargin=12*mm,title='MuseFlow Product Engineering Write-up')
story=[]
story += [Paragraph('PRODUCT ENGINEERING ASSIGNMENT  /  GOSTUDIO.AI',styles['KickerX']), Paragraph('MuseFlow',styles['TitleX']), Paragraph('Your AI creative partner — conversational image and video creation powered by the fal Agent SDK.',styles['SubX'])]
# top banner
banner=Table([[Paragraph('<b>PRODUCT THESIS</b><br/>Creative tools should start with the outcome a person imagines, not a model catalogue or prompt syntax. MuseFlow lets users describe a goal, collaborate with an agent, and iterate in one conversation.',styles['BodyX']), Paragraph('<b>CORE LOOP</b><br/>Describe → Agent plans → Clarify / approve → Generate → Refine',styles['BodyX'])]],colWidths=[100*mm,77*mm])
banner.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),pale),('BOX',(0,0),(-1,-1),.6,HexColor('#DED6FF')),('INNERGRID',(0,0),(-1,-1),.4,HexColor('#DED6FF')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8)]))
story += [banner, Spacer(1,5), Paragraph('USER PROBLEMS PRIORITISED',styles['HeadX'])]
problems=[
('Getting started is intimidating','Natural-language requests and prompt recipes reduce the need to understand models or prompt syntax.'),
('Creative iteration loses context','Follow-up turns reuse the same fal conversation; completed artifact IDs can be referenced during refinement.'),
('Generation feels opaque','SSE snapshots surface agent text, task state, artifacts and errors while work is underway.'),
('The agent needs clarification','Pending questions and approval requests become interactive UI; answers resume the same response.'),
('Users need to bring their own material','Image/video references and public URLs can be attached; outputs stay in the conversation.')]
rows=[[Paragraph('<b>'+a+'</b>',styles['SmallX']),Paragraph(b,styles['SmallX'])] for a,b in problems]
t=Table(rows,colWidths=[52*mm,125*mm]);t.setStyle(TableStyle([('VALIGN',(0,0),(-1,-1),'TOP'),('LINEBELOW',(0,0),(-1,-2),.35,line),('LEFTPADDING',(0,0),(-1,-1),5),('RIGHTPADDING',(0,0),(-1,-1),5),('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),4)]));story.append(t)
story.append(Paragraph('VERSION 1 — WHAT SHIPS',styles['HeadX']))
v1='''<b>1.</b> fal Agent SDK integration with streamed progress and same-conversation follow-ups. &nbsp; <b>2.</b> Image and video creative requests with an auto/image/video preference. &nbsp; <b>3.</b> Agent questions and approvals wired to <font name="Courier">responses.answer()</font> and response streaming. &nbsp; <b>4.</b> Image/video uploads to fal storage with type and size validation, plus public URL references. &nbsp; <b>5.</b> Media cards, image lightbox, video playback, downloads and artifact-based refinement. &nbsp; <b>6.</b> Browser-local history, fal conversation sync/reopen/delete, prompt recipes, responsive UI, drag-and-drop, error states and cancellation. &nbsp; <b>7.</b> Server-side API key handling.'''
story.append(Paragraph(v1,styles['BodyX']))
story.append(Paragraph('VERSION 2 — DELIBERATELY DEFERRED',styles['HeadX']))
v2='''<b>1. Authentication and user accounts</b> — needed for a multi-user public product. &nbsp; <b>2. Database-backed persistence</b> — cross-device history and durable media metadata. &nbsp; <b>3. Custom saved skills</b> — user-authored reusable workflows. &nbsp; <b>4. Project memory, collections and team collaboration</b> — valuable for agencies but broader than the core loop. &nbsp; <b>5. Audio and 3D generation</b> — expand modalities after image/video usability is proven. &nbsp; <b>6. Billing, spend controls and advanced model preferences</b> — needed before public scale.'''
story.append(Paragraph(v2,styles['BodyX']))
story.append(Paragraph('ENGINEERING DECISIONS &amp; LEARNINGS',styles['HeadX']))
story.append(Paragraph('The core path is prioritised over a wide feature surface. The fal Agent SDK owns orchestration, conversation continuity, streamed snapshots, pending inputs, approvals and artifacts. A server-side Next.js layer protects credentials; reference files are uploaded to fal storage. Progress UI is based on real response snapshots rather than invented tool activity. Browser localStorage stores the UI transcript and fal conversation ID; fal remains the source for remote conversation history. This keeps the prototype focused while making the persistence trade-off explicit. Next, I would run first-time usability tests, measure clarification points, compare image/video latency and costs, and promote the most-used recipes into first-class skills.',styles['BodyX']))
# footer note
story.append(Spacer(1,5))
foot=Table([[Paragraph('<b>STACK</b> &nbsp; Next.js · TypeScript · React · fal Agent SDK · Framer Motion · Lucide React',styles['SmallX']),Paragraph('<b>PROTOTYPE NOTE</b> &nbsp; Requires a fal API key with AGENT permission. Media generation may incur charges.',styles['SmallX'])]],colWidths=[88.5*mm,88.5*mm])
foot.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),green),('BOX',(0,0),(-1,-1),.5,HexColor('#C6E9D4')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6)]))
story.append(foot)
doc.build(story)
print(out)
