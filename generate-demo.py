import random,json,datetime,calendar
from pathlib import Path
r=random.Random(72)
catalog=[('Radiohead','OK Computer',['Airbag','Paranoid Android','Karma Police','No Surprises'],'Rock alternativo'),('Arctic Monkeys','AM',['Do I Wanna Know?','R U Mine?','Arabella'],'Indie rock'),('Pink Floyd','Wish You Were Here',['Shine On You Crazy Diamond','Wish You Were Here'],'Rock progresivo'),('Nirvana','Nevermind',['Come As You Are','Lithium','In Bloom'],'Grunge'),('Queens of the Stone Age','Songs for the Deaf',['No One Knows','Go With the Flow','Song for the Dead'],'Stoner rock'),('Soundgarden','Superunknown',['Black Hole Sun','Spoonman','Fell on Black Days'],'Grunge'),('Massive Attack','Mezzanine',['Teardrop','Angel','Inertia Creeps'],'Trip hop'),('Portishead','Dummy',['Glory Box','Sour Times'],'Trip hop'),('Miles Davis','Kind of Blue',['So What','Blue in Green'],'Jazz'),('Daft Punk','Discovery',['Digital Love','One More Time','Harder Better Faster Stronger'],'Electrónica'),('Tool','Lateralus',['Schism','Lateralus'],'Metal progresivo'),('Kyuss','Welcome to Sky Valley',['Gardenia','Asteroid'],'Stoner rock')]
weights=[[10,20,8,15,0,0,0,0,0,2,0,0],[15,18,12,10,1,1,0,0,0,4,0,0],[22,9,16,6,6,3,3,0,0,4,0,0],[12,5,8,5,25,12,6,2,0,4,3,0],[8,3,5,3,32,18,8,5,2,2,8,5],[9,2,4,2,27,12,12,9,8,2,10,12]]
rows=[]
for y in range(2021,2027):
 for m in range(1,13 if y<2026 else 12):
  if y==2024 and m==2:continue
  for d in range(1,calendar.monthrange(y,m)[1]+1):
   if r.random()<.30:continue
   for session in range(r.randint(1,3)):
    t=datetime.datetime(y,m,d,r.choice([7,8,12,17,18,20,21,22]),r.randrange(60),tzinfo=datetime.timezone.utc)
    a=r.choices(range(len(catalog)),weights[y-2021])[0]
    for _ in range(r.randint(3,10)):
     if r.random()<.35:a=r.choices(range(len(catalog)),weights[y-2021])[0]
     artist,album,tracks,genre=catalog[a]; k=r.choices(range(len(tracks)),[5]+[2]*(len(tracks)-1))[0]; skip=r.random()<.13; ms=r.randint(1000,25000) if skip else r.randint(155000,285000);t+=datetime.timedelta(milliseconds=ms+r.randint(0,12000));
     rows.append(dict(ts=t.isoformat().replace('+00:00','Z'),ms_played=ms,master_metadata_album_artist_name=artist,master_metadata_track_name=tracks[k],master_metadata_album_album_name=album,spotify_track_uri=f'demo:track:{a}:{k}',platform=r.choice(['android','windows','ios']),skipped=skip,shuffle=r.random()<.5,demo_genre=genre,atlas_demo=True))
rows.sort(key=lambda x:x['ts']);Path('demo-history.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')));print(len(rows))
