"""Post hoc rehearsal of case search with small simulated private casebooks.

Public cases train a shared classifier. The local index stores the latest instance
of each observed topic. No private description is needed when fitting public weights.
"""
import argparse
import json
from pathlib import Path
import math
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.feature_extraction import DictVectorizer
from sklearn.preprocessing import normalize
from cases import load_cases,ARCHIVE,VALID,TEST,THEMES

PUBLIC=2000
SIZES=(12,24,72,256,1000)
HISTORIES=20
SEED=67023


def matrices(train,queries):
    encoder=DictVectorizer(dtype=np.float64,sort=True)
    return encoder.fit_transform(train),encoder.transform(queries)


def estimate(x,y,q):
    scores=np.zeros((q.shape[0],y.shape[1]),dtype=float)
    for j,labels in enumerate(y.T):
        if not labels.any() or labels.all():
            scores[:,j]=float(labels.all())
            continue
        model=LogisticRegression(C=1.,max_iter=1000,solver="liblinear",random_state=14).fit(x,labels)
        scores[:,j]=model.predict_proba(q)[:,1]
    choice=scores.argmax(1)
    return choice,scores[np.arange(len(choice)),choice]


def select_rule(topic,score,tags):
    # The calibration set never enters the sample of private records or test queries.
    right=tags[np.arange(len(topic)),topic]
    options=[]
    for threshold in np.unique(score):
        mask=score>=threshold
        n=int(mask.sum())
        if n>=30 and right[mask].mean()>=.8:
            options.append((n,float(threshold),int(right[mask].sum())))
    return max(options) if options else (0,None,0)


def recommend(tags,topic,conf,threshold=0.):
    latest=np.full(len(THEMES),-1,dtype=int)
    for i,t in enumerate(tags):
        latest[t]=i
    candidates=latest[topic]
    candidates[conf<threshold]=-1
    return candidates


def measure(tags,actual,ids,topic=None):
    use=ids>=0
    eligible=actual.any(1)
    correct=(tags[ids]&actual).any(1) & use
    result={"first_hit_supported":float(correct[eligible].mean()),"offers":int(use.sum()),
            "correct":int(correct.sum()),"offers_without_target":int((use & ~eligible).sum())}
    if topic is not None:
        hit=actual[np.arange(len(actual)),topic]&use
        result["named_topic_hits"]=int(hit.sum())
        result["named_topic_rate_supported"]=float(hit[eligible].mean())
        assert (correct|~hit).all()
    return result


def stats(sample):
    summary={}
    for method in sample[0]:
        d={}
        for key in sample[0][method]:
            values=[x[method][key] for x in sample]
            d[key]={"mean":round(float(np.mean(values)),6),
                    "p10_p90":[round(float(v),6) for v in np.quantile(values,[.1,.9])]}
        if "offers" in d and d["offers"]["mean"]:
            for key in ("correct","named_topic_hits"):
                if key in d:
                    d[key+"_per_offer"]=round(d[key]["mean"]/d["offers"]["mean"],6)
        summary[method]=d
    return summary


def run():
    corpus,digest=load_cases()
    fields=[r["board"] | r["line"] for r in corpus]
    labels=np.array([r["tags"] for r in corpus],dtype=bool)
    target=labels[-TEST:]
    eligible=target.any(1)
    x,q=matrices(fields[:PUBLIC],fields[ARCHIVE:])
    topic,conf=estimate(x,labels[:PUBLIC],q)
    count,cut,hits=select_rule(topic[:VALID],conf[:VALID],labels[ARCHIVE:-TEST])
    prediction=topic[VALID:]
    certainty=conf[VALID:]
    valid=target[np.arange(TEST),prediction]
    report={"posthoc":True,"digest":digest,"shared_training_cases":PUBLIC,
            "private_pool":ARCHIVE-PUBLIC,"seed":SEED,"nested_permutations":HISTORIES,
            "validation":VALID,"query_count":int(TEST),"queries_with_target":int(eligible.sum()),
            "public_threshold":cut,"validation_accepted":count,"validation_topic_matches":hits,
            "public_topic_hit_rate_on_supported":float(valid[eligible].mean()),"histories":{}}
    rng=np.random.default_rng(SEED)
    draws=[rng.permutation(np.arange(PUBLIC,ARCHIVE)) for _ in range(HISTORIES)]
    for n in SIZES:
        trials=[]
        for indexes in draws:
            ix=indexes[:n]
            tags=labels[ix]
            private,q=matrices([fields[i] for i in ix],fields[-TEST:])
            private_pred,private_cert=estimate(private,tags,q)
            sim=(normalize(q)@normalize(private).T).toarray()
            near=int(n)-1-np.argmax(sim[:,::-1],axis=1)
            direct=recommend(tags,private_pred,private_cert)
            public=recommend(tags,prediction,certainty)
            selective=recommend(tags,prediction,certainty,math.inf if cut is None else cut)
            # Additional challenge after the first private-only versus public-only comparison.
            combined=np.concatenate((np.arange(PUBLIC),ix))
            all_train,all_q=matrices([fields[i] for i in combined],fields[ARCHIVE:])
            mixed_pred,mixed_cert=estimate(all_train,labels[combined],all_q)
            _,mixed_cut,_=select_rule(mixed_pred[:VALID],mixed_cert[:VALID],labels[ARCHIVE:-TEST])
            mixed_pred,mixed_cert=mixed_pred[VALID:],mixed_cert[VALID:]
            jointly=recommend(tags,mixed_pred,mixed_cert)
            filtered=recommend(tags,mixed_pred,mixed_cert,math.inf if mixed_cut is None else mixed_cut)
            match=(target[eligible].astype(np.int8)@tags.T)>0
            assert not np.intersect1d(ix,np.arange(PUBLIC)).size
            entry={
                "available":{"any_matching":float(match.any(1).mean()),"uniform":float(match.mean()),
                             "distinct_themes":int(tags.any(0).sum())},
                "sparse_nearest":measure(tags,target,near),
                "private_fit":measure(tags,target,direct,private_pred),
                "public_fit":measure(tags,target,public,prediction),
                "public_selective":measure(tags,target,selective,prediction),
                "combined_fit":measure(tags,target,jointly,mixed_pred),
                "combined_selective":measure(tags,target,filtered,mixed_pred)}
            entry["paired_combined_minus_public"]={
                k:entry["combined_fit"][k]-entry["public_fit"][k]
                for k in ("first_hit_supported","named_topic_rate_supported")}
            trials.append(entry)
        result=stats(trials)
        report["histories"][str(n)]=result
        print("Private rows",n,"attainable",result["available"]["any_matching"]["mean"],
              "hits",[result[m]["first_hit_supported"]["mean"] for m in
                      ("sparse_nearest","private_fit","public_fit")],
              "selective",result["public_selective"].get("named_topic_hits_per_offer"),
              "offers",result["public_selective"]["offers"]["mean"],flush=True)
    return report


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=Path("portable-results.json"))
    args=p.parse_args()
    args.out.write_text(json.dumps(run(),indent=2)+"\n")
