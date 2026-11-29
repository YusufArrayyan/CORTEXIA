from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
import bcrypt
from pymongo import ReturnDocument
from core import db, uid, now, teacher, current_user, Document, audit, data_owner

router=APIRouter(tags=['content'])
class StudentInput(BaseModel):
    alias:str=Field(min_length=2,max_length=50)
    grade:int=Field(ge=1,le=6)
    login_code:str=Field(default='1234',min_length=4,max_length=20)
    @field_validator('alias')
    @classmethod
    def check_alias(cls,v):
        if len(v.strip())<2: raise ValueError('Alias minimal 2 karakter')
        return v.strip()
class TextInput(BaseModel):
    title:str=Field(min_length=3,max_length=120)
    content:str=Field(min_length=5,max_length=8000)
    level:int=Field(ge=1,le=6)
    @field_validator('title','content')
    @classmethod
    def clean(cls,v):
        if not v.strip():raise ValueError('Kolom tidak boleh kosong')
        return v.strip()

async def initialize_content():
    text={'id':'rani-taman','title':'Petualangan Rani di Taman Ajaib','content':'Pagi ini, Rani pergi ke taman bunga bersama Ibu. Di sana, Rani melihat kupu-kupu berwarna kuning terbang riang di atas kelopak mawar. “Lihat Ibu, kupu-kupunya indah sekali!” seru Rani sambil tersenyum manis.','level':2,'source':'Teks dari UI Reading Assessment lampiran pengguna','image':'/assets/rani.webp','owner_id':'shared','word_count':33}
    text['word_count']=len(text['content'].split())
    await db.texts.update_one({'id':text['id']},{'$setOnInsert':text},upsert=True)

@router.get('/texts',response_model=list[Document])
async def texts(user=Depends(current_user)):
    owner=data_owner(user)
    owners=[owner]
    if user['role']=='student':
        memberships=await db.class_memberships.find(
            {'user_id':user['id'],'status':'joined'},{'_id':0,'teacher_id':1}
        ).to_list(100)
        owners.extend(m['teacher_id'] for m in memberships)
    return await db.texts.find({'owner_id':{'$in':['shared',*owners]}},{'_id':0}).to_list(100)

@router.post('/texts',response_model=Document)
async def add_text(data:TextInput,user=Depends(teacher)):
    doc={**data.model_dump(),'id':uid(),'owner_id':user['id'],'word_count':len(data.content.split()),'source':'Materi guru','created_at':now()}
    await db.texts.insert_one(doc.copy());return doc

@router.patch('/texts/{id}',response_model=Document)
async def edit_text(id:str,data:TextInput,user=Depends(teacher)):
    values={**data.model_dump(),'word_count':len(data.content.split()),'source':'Materi guru'}
    r=await db.texts.find_one_and_update({'id':id,'owner_id':user['id']},{'$set':values},return_document=ReturnDocument.AFTER,projection={'_id':0})
    if not r:raise HTTPException(404,'Materi tidak ditemukan.')
    await audit(user['id'],'edit_text',id)
    return r

@router.delete('/texts/{id}')
async def delete_text(id:str,user=Depends(teacher)):
    r=await db.texts.delete_one({'id':id,'owner_id':user['id']})
    if not r.deleted_count:raise HTTPException(404,'Materi tidak ditemukan atau merupakan materi bersama.')
    return {'ok':True}

@router.get('/students',response_model=list[Document])
async def students(user=Depends(current_user)):
    owner=data_owner(user)
    if user['role']=='student':
        records=await db.students.find(
            {'user_id':user['id'],'status':'joined'},
            {'_id':0,'login_code':0,'login_code_hash':0}
        ).to_list(100)
        if records:
            return records
        if user.get('student_id'):
            legacy=await db.students.find_one(
                {'owner_id':owner,'id':user['student_id']},
                {'_id':0,'login_code':0,'login_code_hash':0}
            )
            return [legacy] if legacy else []
        return []
    return await db.students.find(
        {'owner_id':owner},{'_id':0,'login_code':0,'login_code_hash':0}
    ).to_list(500)

@router.post('/students',response_model=Document)
async def add_student(data:StudentInput,user=Depends(current_user)):
    if user['role']!='teacher':raise HTTPException(403,'Hanya guru yang dapat menambahkan pembaca.')
    values=data.model_dump()
    login_code=values.pop('login_code')
    code_hash=bcrypt.hashpw(login_code.encode(),bcrypt.gensalt()).decode()
    doc={**values,'login_code_hash':code_hash,'id':uid(),'owner_id':user['id'],'created_at':now()}
    await db.students.insert_one(doc.copy())
    email=f"student-{doc['id']}@cortexia.local"
    account={'id':uid(),'email':email,'name':doc['alias'],'role':'student','password':bcrypt.hashpw(login_code.encode(),bcrypt.gensalt()).decode(),'student_id':doc['id'],'teacher_id':doc['owner_id'],'created_at':now()}
    await db.users.insert_one(account)
    await audit(user['id'],'create_student',doc['id'])
    return {k:v for k,v in doc.items() if k!='login_code'}

@router.delete('/students/{id}')
async def delete_student(id:str,user=Depends(current_user)):
    if user['role']!='teacher':raise HTTPException(403,'Hanya guru yang dapat menghapus pembaca.')
    r=await db.students.delete_one({'id':id,'owner_id':user['id']})
    if not r.deleted_count:raise HTTPException(404,'Siswa tidak ditemukan.')
    await db.sessions.delete_many({'student_id':id,'owner_id':user['id']})
    await db.practices.delete_many({'student_id':id,'owner_id':user['id']})
    await db.users.delete_many({'student_id':id,'teacher_id':user['id']})
    await audit(user['id'],'delete_student_and_sessions',id)
    return {'ok':True}

@router.get('/dashboard')
async def dashboard(user=Depends(current_user)):
    owner=data_owner(user)
    query={'owner_id':owner}
    if user['role']=='student':
        memberships=await db.students.find(
            {'user_id':user['id'],'status':'joined'},
            {'_id':0,'id':1,'owner_id':1}
        ).to_list(100)
        member_ids=[m['id'] for m in memberships]
        if user.get('student_id'):
            member_ids.append(user['student_id'])
        owners=list({owner,*(m['owner_id'] for m in memberships)})
        query={'owner_id':{'$in':owners},'student_id':{'$in':member_ids}}
    # Ringkasan saja: data tatapan/kata mentah hanya diambil di halaman hasil sesi.
    light={'_id':0,'gaze_points':0,'segments':0,'layouts':0,'words':0,'reference':0,'metrics.annotations':0,'metrics.word_observations':0,'metrics.gaze.scanpath':0,'metrics.gaze.line_timeline':0,'metrics.gaze.words':0,'metrics.pronunciation.words':0}
    rows=await db.sessions.find(query,light).sort('created_at',-1).to_list(300)
    # Rerata ketepatan hanya dari sesi dengan transkrip andal (sesi lama tanpa field dianggap andal).
    with_accuracy=[r for r in rows if r.get('metrics',{}).get('accuracy') is not None]
    valid=[r for r in with_accuracy if r['metrics'].get('speech_reliable',True)]
    practice_query=query
    student_count=await db.students.count_documents({'owner_id':owner})
    if user['role']=='student':
        practice_query={'owner_id':user['id']}
        if user.get('student_id'):
            practice_query={
                '$or':[
                    {'owner_id':user['id']},
                    {'owner_id':owner,'student_id':user['student_id']},
                ]
            }
        student_count=len(memberships) or (1 if user.get('student_id') else 0)
    else:
        accounts=await db.students.find(
            {'owner_id':owner,'user_id':{'$exists':True}},
            {'_id':0,'user_id':1}
        ).to_list(500)
        practice_owners=[owner,*[s['user_id'] for s in accounts]]
        practice_query={'owner_id':{'$in':practice_owners}}
    practices=await db.practices.find(practice_query,{'_id':0,'words':0,'assessment.words':0,'assessment.forced_choice.competitors':0}).sort('created_at',-1).to_list(100)
    return {'students':student_count,'session_count':len(rows),'average_accuracy':round(sum(r['metrics']['accuracy'] for r in valid)/len(valid),1) if valid else None,'accuracy_sessions':len(valid),'accuracy_sessions_excluded':len(with_accuracy)-len(valid),'reading_minutes':round(sum(r.get('duration',0) for r in rows)/60,1),'sessions':rows,'practice_count':await db.practices.count_documents(practice_query),'practices':practices}

@router.get('/audit',response_model=list[Document])
async def audit_log(user=Depends(teacher)):
    return await db.audit.find({'user_id':user['id']},{'_id':0}).sort('created_at',-1).to_list(100)